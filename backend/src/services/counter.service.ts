import { prisma } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { badRequest, conflict, notFound } from '../utils/errors';
import { operatingDayFor } from '../utils/time';
import { assertOrgAdmin, assertOrgRole } from './access.service';
import { presentTokenForStaff } from './presenters';
import { staffTokenInclude } from './queueAdmin.service';
import { afterQueueChange } from './queueEngine.service';
import { emitOrgChanged } from '../sockets/emitter';

const counterInclude = {
  queues: { include: { queue: { select: { id: true, name: true, tokenPrefix: true, status: true, isArchived: true } } } },
  assignments: { include: { staff: { select: { id: true, name: true, email: true } } } },
  currentToken: { include: staffTokenInclude },
  organisation: { select: { id: true, name: true, slug: true, timezone: true } },
} as const;

async function present(counters: Awaited<ReturnType<typeof fetchCounters>>) {
  const ids = counters.map((c) => c.id);
  const days = new Map(counters.map((c) => [c.organisationId, operatingDayFor(c.organisation.timezone)]));
  const served = ids.length
    ? await prisma.token.groupBy({
        by: ['counterId'],
        where: { counterId: { in: ids }, status: 'COMPLETED', operatingDay: { in: [...new Set(days.values())] } },
        _count: true,
      })
    : [];
  return counters.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    isActive: c.isActive,
    organisation: { id: c.organisation.id, name: c.organisation.name, slug: c.organisation.slug },
    queues: c.queues.filter((q) => !q.queue.isArchived).map((q) => q.queue),
    staff: c.assignments.map((a) => a.staff),
    currentToken: c.currentToken ? presentTokenForStaff(c.currentToken) : null,
    servedToday: served.find((s) => s.counterId === c.id)?._count ?? 0,
  }));
}

function fetchCounters(where: Parameters<typeof prisma.counter.findMany>[0] extends infer A ? (A extends { where?: infer W } ? W : never) : never) {
  return prisma.counter.findMany({ where, include: counterInclude, orderBy: { name: 'asc' } });
}

/** Admins see every counter; staff only those assigned to them. */
export async function listCounters(user: AuthUser, organisationId: string) {
  const m = await assertOrgRole(user, organisationId);
  const where = m.role === 'ADMIN' ? { organisationId } : { organisationId, assignments: { some: { staffUserId: user.id } } };
  return present(await fetchCounters(where));
}

/** Counters the current user can operate, across all their organisations. */
export async function myCounters(user: AuthUser) {
  const memberships = await prisma.organisationMember.findMany({ where: { userId: user.id, isActive: true, organisation: { isActive: true } } });
  const adminOrgs = memberships.filter((m) => m.role === 'ADMIN').map((m) => m.organisationId);
  const staffOrgs = memberships.filter((m) => m.role === 'STAFF').map((m) => m.organisationId);
  return present(
    await fetchCounters({
      OR: [
        { organisationId: { in: adminOrgs } },
        { organisationId: { in: staffOrgs }, assignments: { some: { staffUserId: user.id } } },
      ],
    }),
  );
}

export async function getCounter(user: AuthUser, id: string) {
  const counter = await prisma.counter.findUnique({ where: { id } });
  if (!counter) throw notFound('Counter');
  const list = await listCounters(user, counter.organisationId);
  const found = list.find((c) => c.id === id);
  if (!found) throw notFound('Counter');
  return found;
}

async function validateLinks(organisationId: string, queueIds?: string[], staffUserIds?: string[]) {
  if (queueIds?.length) {
    const n = await prisma.queue.count({ where: { id: { in: queueIds }, organisationId, isArchived: false } });
    if (n !== new Set(queueIds).size) throw badRequest('One or more queues do not belong to this organisation.');
  }
  if (staffUserIds?.length) {
    const n = await prisma.organisationMember.count({ where: { userId: { in: staffUserIds }, organisationId, isActive: true } });
    if (n !== new Set(staffUserIds).size) throw badRequest('One or more staff members are not active members of this organisation.');
  }
}

export interface CounterInput {
  name: string;
  isActive?: boolean;
  queueIds?: string[];
  staffUserIds?: string[];
}

export async function createCounter(user: AuthUser, data: CounterInput & { organisationId: string }) {
  await assertOrgAdmin(user, data.organisationId);
  await validateLinks(data.organisationId, data.queueIds, data.staffUserIds);
  const exists = await prisma.counter.findUnique({ where: { organisationId_name: { organisationId: data.organisationId, name: data.name } } });
  if (exists) throw conflict('COUNTER_EXISTS', `A counter named "${data.name}" already exists.`);
  const counter = await prisma.counter.create({
    data: {
      organisationId: data.organisationId,
      name: data.name,
      isActive: data.isActive ?? true,
      queues: { create: [...new Set(data.queueIds ?? [])].map((queueId) => ({ queueId })) },
      assignments: { create: [...new Set(data.staffUserIds ?? [])].map((staffUserId) => ({ staffUserId })) },
    },
  });
  emitOrgChanged(data.organisationId, 'counter-created');
  return getCounter(user, counter.id);
}

export async function updateCounter(user: AuthUser, id: string, data: Partial<CounterInput>) {
  const existing = await prisma.counter.findUnique({ where: { id }, include: { currentToken: true, queues: true } });
  if (!existing) throw notFound('Counter');
  await assertOrgAdmin(user, existing.organisationId);
  await validateLinks(existing.organisationId, data.queueIds, data.staffUserIds);

  if (data.isActive === false && existing.currentToken && ['CALLED', 'SERVING'].includes(existing.currentToken.status)) {
    throw conflict('COUNTER_BUSY', `${existing.name} is handling token ${existing.currentToken.tokenNumber}. Finish it before deactivating.`);
  }
  if (data.name && data.name !== existing.name) {
    const clash = await prisma.counter.findUnique({ where: { organisationId_name: { organisationId: existing.organisationId, name: data.name } } });
    if (clash) throw conflict('COUNTER_EXISTS', `A counter named "${data.name}" already exists.`);
  }

  await prisma.$transaction(async (tx) => {
    await tx.counter.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive, ...(data.isActive ? {} : { status: 'CLOSED' }) } : {}),
      },
    });
    if (data.queueIds) {
      await tx.counterQueue.deleteMany({ where: { counterId: id } });
      await tx.counterQueue.createMany({ data: [...new Set(data.queueIds)].map((queueId) => ({ counterId: id, queueId })) });
    }
    if (data.staffUserIds) {
      await tx.counterAssignment.deleteMany({ where: { counterId: id } });
      await tx.counterAssignment.createMany({ data: [...new Set(data.staffUserIds)].map((staffUserId) => ({ counterId: id, staffUserId })) });
    }
  });
  const affected = new Set([...existing.queues.map((q) => q.queueId), ...(data.queueIds ?? [])]);
  for (const q of affected) afterQueueChange(existing.organisationId, q, 'counter-updated');
  emitOrgChanged(existing.organisationId, 'counter-updated');
  return getCounter(user, id);
}

/** Counter performance: tokens served, avg service and wait times (last N days). */
export async function counterPerformance(user: AuthUser, organisationId: string, days = 30) {
  await assertOrgAdmin(user, organisationId);
  const since = new Date(Date.now() - days * 86400000);
  const rows = await prisma.$queryRaw<
    { counter_id: string; name: string; served: bigint; avg_service: number | null; avg_wait: number | null; skipped: bigint }[]
  >`
    SELECT c.id AS counter_id, c.name,
      COUNT(t.id) FILTER (WHERE t.status = 'COMPLETED') AS served,
      AVG(EXTRACT(EPOCH FROM (t.completed_at - t.service_started_at)) / 60) FILTER (WHERE t.status = 'COMPLETED' AND t.service_started_at IS NOT NULL) AS avg_service,
      AVG(EXTRACT(EPOCH FROM (t.called_at - t.joined_at)) / 60) FILTER (WHERE t.called_at IS NOT NULL) AS avg_wait,
      COUNT(t.id) FILTER (WHERE t.status IN ('SKIPPED', 'NO_SHOW')) AS skipped
    FROM counters c
    LEFT JOIN tokens t ON t.counter_id = c.id AND t.joined_at >= ${since}
    WHERE c.organisation_id = ${organisationId}::uuid
    GROUP BY c.id, c.name
    ORDER BY c.name`;
  return rows.map((r) => ({
    counterId: r.counter_id,
    name: r.name,
    served: Number(r.served),
    skippedOrNoShow: Number(r.skipped),
    avgServiceMinutes: r.avg_service != null ? Math.round(Number(r.avg_service) * 10) / 10 : null,
    avgWaitMinutes: r.avg_wait != null ? Math.round(Number(r.avg_wait) * 10) / 10 : null,
  }));
}
