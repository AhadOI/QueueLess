import { prisma } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { notFound } from '../utils/errors';
import { assertOrgAdmin, getMembership } from './access.service';
import { createQueue } from './queueAdmin.service';
import { emitOrgChanged } from '../sockets/emitter';

/** "Services" = what an organisation offers (General Consultation, Pharmacy …). */

export async function listServices(organisationId: string, viewer?: AuthUser) {
  let includeInactive = false;
  if (viewer) {
    const m = await getMembership(viewer.id, organisationId);
    includeInactive = Boolean(m?.isActive && m.role === 'ADMIN');
  }
  return prisma.service.findMany({
    where: { organisationId, ...(includeInactive ? {} : { isActive: true }) },
    orderBy: { name: 'asc' },
    include: { queues: { where: { isArchived: false }, select: { id: true, name: true, tokenPrefix: true, status: true } } },
  });
}

export interface ServiceInput {
  name: string;
  description?: string | null;
  averageServiceTime: number;
  remoteJoiningEnabled?: boolean;
  walkInEnabled?: boolean;
  isActive?: boolean;
}

export async function createService(
  user: AuthUser,
  data: ServiceInput & { organisationId: string; createQueue?: { name?: string; tokenPrefix: string; maxCapacity?: number | null } },
) {
  await assertOrgAdmin(user, data.organisationId);
  const { createQueue: queueInput, ...serviceData } = data;
  const service = await prisma.service.create({ data: serviceData });
  if (queueInput) {
    await createQueue(user, {
      organisationId: data.organisationId,
      serviceId: service.id,
      name: queueInput.name || service.name,
      tokenPrefix: queueInput.tokenPrefix,
      maxCapacity: queueInput.maxCapacity ?? null,
    });
  }
  emitOrgChanged(data.organisationId, 'service-created');
  return prisma.service.findUniqueOrThrow({ where: { id: service.id }, include: { queues: true } });
}

export async function updateService(user: AuthUser, id: string, data: Partial<ServiceInput>) {
  const existing = await prisma.service.findUnique({ where: { id } });
  if (!existing) throw notFound('Service');
  await assertOrgAdmin(user, existing.organisationId);
  const service = await prisma.service.update({ where: { id }, data });
  emitOrgChanged(existing.organisationId, 'service-updated');
  return service;
}

/**
 * Deletes a service that was never used; otherwise deactivates it (history is
 * kept) and closes its queues to new customers.
 */
export async function removeService(user: AuthUser, id: string) {
  const existing = await prisma.service.findUnique({ where: { id }, include: { _count: { select: { queues: true } } } });
  if (!existing) throw notFound('Service');
  await assertOrgAdmin(user, existing.organisationId);
  if (existing._count.queues === 0) {
    await prisma.service.delete({ where: { id } });
    emitOrgChanged(existing.organisationId, 'service-deleted');
    return { deleted: true, deactivated: false };
  }
  await prisma.$transaction([
    prisma.service.update({ where: { id }, data: { isActive: false } }),
    prisma.queue.updateMany({ where: { serviceId: id, status: { not: 'CLOSED' } }, data: { status: 'CLOSED' } }),
  ]);
  emitOrgChanged(existing.organisationId, 'service-deactivated');
  return { deleted: false, deactivated: true };
}
