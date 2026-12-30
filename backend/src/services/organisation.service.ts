import type { OrganisationType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { notFound, badRequest } from '../utils/errors';
import { slugify } from '../utils/slug';
import { isValidTimeZone, isWithinOperatingHours, type OperatingHours } from '../utils/time';
import { assertOrgAdmin } from './access.service';
import { summariseQueues, type PublicQueueSummary } from './queueState.service';
import { emitOrgChanged } from '../sockets/emitter';

export function defaultOperatingHours(): OperatingHours {
  const day = { open: '09:00', close: '17:00', closed: false };
  return { mon: day, tue: day, wed: day, thu: day, fri: day, sat: { open: '09:00', close: '13:00', closed: false }, sun: { open: '00:00', close: '00:00', closed: true } };
}

export async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name) || 'organisation';
  let slug = base;
  for (let i = 2; await prisma.organisation.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
  return slug;
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export async function findOrganisation(idOrSlug: string) {
  const org = await prisma.organisation.findFirst({
    where: isUuid(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug },
  });
  if (!org) throw notFound('Organisation');
  return org;
}

/** Aggregates queue summaries into an organisation-level status for cards. */
function aggregate(queues: PublicQueueSummary[]) {
  const usable = queues.filter((q) => q.serviceActive);
  const open = usable.filter((q) => q.status === 'OPEN');
  const status = open.length > 0 ? 'OPEN' : usable.some((q) => q.status === 'PAUSED') ? 'PAUSED' : 'CLOSED';
  return {
    queueStatus: status,
    openQueues: open.length,
    totalWaiting: usable.reduce((s, q) => s + q.waitingCount, 0),
    shortestWaitMinutes: open.length ? Math.min(...open.map((q) => q.estimatedWaitMinutes)) : null,
    remoteJoiningAvailable: open.some((q) => q.remoteJoiningEnabled && !q.isFull),
  };
}

export async function listPublicOrganisations(filters: { search?: string; type?: OrganisationType; city?: string }) {
  const where: Prisma.OrganisationWhereInput = { isActive: true };
  if (filters.type) where.organisationType = filters.type;
  if (filters.city) where.city = { equals: filters.city, mode: 'insensitive' };
  if (filters.search) {
    const q = filters.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { city: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { services: { some: { name: { contains: q, mode: 'insensitive' }, isActive: true } } },
    ];
  }
  const orgs = await prisma.organisation.findMany({
    where,
    orderBy: { name: 'asc' },
    include: { services: { where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } } },
  });
  const queues = await summariseQueues({ organisationId: { in: orgs.map((o) => o.id) }, isArchived: false });
  return orgs.map((o) => {
    const own = queues.filter((q) => q.organisationId === o.id);
    return {
      id: o.id,
      slug: o.slug,
      name: o.name,
      description: o.description,
      organisationType: o.organisationType,
      address: o.address,
      city: o.city,
      logoUrl: o.logoUrl,
      services: o.services,
      openNow: isWithinOperatingHours(o.operatingHours as OperatingHours, o.timezone),
      ...aggregate(own),
    };
  });
}

export async function getPublicOrganisation(idOrSlug: string) {
  const org = await findOrganisation(idOrSlug);
  if (!org.isActive) throw notFound('Organisation');
  const [services, queues] = await Promise.all([
    prisma.service.findMany({ where: { organisationId: org.id, isActive: true }, orderBy: { name: 'asc' } }),
    summariseQueues({ organisationId: org.id, isArchived: false, service: { isActive: true } }),
  ]);
  return {
    ...org,
    openNow: isWithinOperatingHours(org.operatingHours as OperatingHours, org.timezone),
    services: services.map((s) => ({ ...s, queues: queues.filter((q) => q.serviceId === s.id) })),
    ...aggregate(queues),
  };
}

export interface OrganisationInput {
  name?: string;
  description?: string | null;
  organisationType?: OrganisationType;
  address?: string | null;
  city?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  logoUrl?: string | null;
  timezone?: string;
  operatingHours?: OperatingHours | null;
  enforceOperatingHours?: boolean;
  allowCustomerCancel?: boolean;
  staffCanCancel?: boolean;
  approachingThreshold?: number;
  displayAnnouncement?: string | null;
}

function assertTz(tz?: string) {
  if (tz && !isValidTimeZone(tz)) throw badRequest(`Unknown timezone "${tz}". Use an IANA name such as Europe/London.`);
}

export async function createOrganisation(user: AuthUser, data: OrganisationInput & { name: string; organisationType: OrganisationType }) {
  assertTz(data.timezone);
  const slug = await uniqueSlug(data.name);
  return prisma.$transaction(async (tx) => {
    const org = await tx.organisation.create({
      data: {
        ...data,
        slug,
        operatingHours: (data.operatingHours ?? defaultOperatingHours()) as unknown as Prisma.InputJsonValue,
      },
    });
    await tx.organisationMember.create({ data: { userId: user.id, organisationId: org.id, role: 'ADMIN' } });
    if (user.role === 'CUSTOMER') await tx.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
    return org;
  });
}

export async function updateOrganisation(user: AuthUser, id: string, data: OrganisationInput) {
  await assertOrgAdmin(user, id);
  assertTz(data.timezone);
  const { operatingHours, ...rest } = data;
  const org = await prisma.organisation.update({
    where: { id },
    data: {
      ...rest,
      ...(operatingHours !== undefined ? { operatingHours: (operatingHours ?? undefined) as unknown as Prisma.InputJsonValue } : {}),
    },
  });
  emitOrgChanged(id, 'organisation-updated');
  return org;
}

/** Soft delete: deactivates the organisation, keeping all history. */
export async function deactivateOrganisation(user: AuthUser, id: string) {
  await assertOrgAdmin(user, id);
  await prisma.$transaction([
    prisma.queue.updateMany({ where: { organisationId: id, status: { not: 'CLOSED' } }, data: { status: 'CLOSED' } }),
    prisma.organisation.update({ where: { id }, data: { isActive: false } }),
  ]);
  emitOrgChanged(id, 'organisation-deactivated');
}
