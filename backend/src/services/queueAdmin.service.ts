import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { badRequest, conflict, notFound } from '../utils/errors';
import type { OperatingHours } from '../utils/time';
import { assertOrgAdmin, assertOrgRole, assertQueueOperator } from './access.service';
import { summariseQueues } from './queueState.service';
import { presentTokenForStaff } from './presenters';
import { emitOrgChanged } from '../sockets/emitter';
import { operatingDayFor } from '../utils/time';

export interface QueueInput {
  name: string;
  tokenPrefix: string;
  maxCapacity?: number | null;
  operatingHours?: OperatingHours | null;
}

async function assertPrefixAvailable(organisationId: string, prefix: string, exceptQueueId?: string) {
  const clash = await prisma.queue.findFirst({
    where: { organisationId, tokenPrefix: prefix, isArchived: false, ...(exceptQueueId ? { id: { not: exceptQueueId } } : {}) },
  });
  if (clash) throw conflict('PREFIX_TAKEN', `Token prefix "${prefix}" is already used by the ${clash.name} queue.`);
}

/** All queues of an organisation with live stats and linked counters (members only). */
export async function listQueuesForOrganisation(user: AuthUser, organisationId: string) {
  await assertOrgRole(user, organisationId);
  const [summaries, queues] = await Promise.all([
    summariseQueues({ organisationId, isArchived: false }),
    prisma.queue.findMany({
      where: { organisationId, isArchived: false },
      select: {
        id: true,
        operatingHours: true,
        nextTokenNumber: true,
        createdAt: true,
        counters: { select: { counter: { select: { id: true, name: true, status: true, isActive: true } } } },
      },
    }),
  ]);
  return summaries.map((s) => {
    const extra = queues.find((q) => q.id === s.id)!;
    return {
      ...s,
      operatingHours: extra.operatingHours,
      nextTokenNumber: extra.nextTokenNumber,
      createdAt: extra.createdAt,
      counters: extra.counters.map((c) => c.counter),
    };
  });
}

export async function createQueue(user: AuthUser, data: QueueInput & { organisationId: string; serviceId: string }) {
  await assertOrgAdmin(user, data.organisationId);
  const service = await prisma.service.findUnique({ where: { id: data.serviceId } });
  if (!service || service.organisationId !== data.organisationId) throw badRequest('Service does not belong to this organisation.');
  const prefix = data.tokenPrefix.toUpperCase();
  await assertPrefixAvailable(data.organisationId, prefix);
  const queue = await prisma.queue.create({
    data: {
      organisationId: data.organisationId,
      serviceId: data.serviceId,
      name: data.name,
      tokenPrefix: prefix,
      maxCapacity: data.maxCapacity ?? null,
      operatingHours: (data.operatingHours ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
      status: 'CLOSED',
    },
  });
  await prisma.queueEvent.create({
    data: { organisationId: data.organisationId, queueId: queue.id, staffUserId: user.id, eventType: 'QUEUE_CREATED', metadata: { name: queue.name } },
  });
  emitOrgChanged(data.organisationId, 'queue-created');
  return queue;
}

export async function updateQueue(user: AuthUser, id: string, data: Partial<QueueInput>) {
  const existing = await prisma.queue.findUnique({ where: { id }, include: { organisation: true } });
  if (!existing || existing.isArchived) throw notFound('Queue');
  await assertOrgAdmin(user, existing.organisationId);
  const update: Prisma.QueueUpdateInput = {};
  if (data.name !== undefined) update.name = data.name;
  if (data.maxCapacity !== undefined) update.maxCapacity = data.maxCapacity;
  if (data.operatingHours !== undefined) update.operatingHours = (data.operatingHours ?? undefined) as unknown as Prisma.InputJsonValue;
  if (data.tokenPrefix !== undefined) {
    const prefix = data.tokenPrefix.toUpperCase();
    if (prefix !== existing.tokenPrefix) {
      const today = operatingDayFor(existing.organisation.timezone);
      const issuedToday = await prisma.token.count({ where: { queueId: id, operatingDay: today } });
      if (issuedToday > 0) {
        throw conflict('PREFIX_LOCKED', 'Tokens have already been issued today. The prefix can be changed from the next operating day.');
      }
      await assertPrefixAvailable(existing.organisationId, prefix, id);
      update.tokenPrefix = prefix;
    }
  }
  const queue = await prisma.queue.update({ where: { id }, data: update });
  await prisma.queueEvent.create({
    data: { organisationId: existing.organisationId, queueId: id, staffUserId: user.id, eventType: 'QUEUE_UPDATED', metadata: data as Prisma.InputJsonValue },
  });
  emitOrgChanged(existing.organisationId, 'queue-updated');
  return queue;
}

/** Archives a closed, empty queue. Token history is retained. */
export async function archiveQueue(user: AuthUser, id: string) {
  const existing = await prisma.queue.findUnique({ where: { id } });
  if (!existing || existing.isArchived) throw notFound('Queue');
  await assertOrgAdmin(user, existing.organisationId);
  if (existing.status !== 'CLOSED') throw conflict('QUEUE_NOT_CLOSED', 'Close the queue before archiving it.');
  const active = await prisma.token.count({ where: { queueId: id, status: { in: ['WAITING', 'CALLED', 'SERVING', 'SKIPPED'] } } });
  if (active > 0) throw conflict('QUEUE_NOT_EMPTY', `${active} token(s) are still active in this queue.`);
  await prisma.$transaction([
    prisma.counterQueue.deleteMany({ where: { queueId: id } }),
    prisma.queue.update({ where: { id }, data: { isArchived: true } }),
  ]);
  emitOrgChanged(existing.organisationId, 'queue-archived');
}

export const staffTokenInclude = {
  customer: { select: { id: true, name: true, email: true, phone: true } },
  counter: { select: { id: true, name: true } },
  queue: { select: { id: true, name: true, tokenPrefix: true, service: { select: { id: true, name: true } } } },
} satisfies Prisma.TokenInclude;

/** Tokens of a queue for staff (today by default). */
export async function listQueueTokens(
  user: AuthUser,
  queueId: string,
  opts: { scope: 'active' | 'today' | 'all'; search?: string; limit?: number },
) {
  const { queue } = await assertQueueOperator(user, queueId);
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: queue.organisationId } });
  const today = operatingDayFor(org.timezone);
  const where: Prisma.TokenWhereInput = { queueId };
  if (opts.scope === 'active') {
    where.operatingDay = today;
    where.status = { in: ['WAITING', 'CALLED', 'SERVING', 'SKIPPED'] };
  } else if (opts.scope === 'today') {
    where.operatingDay = today;
  }
  if (opts.search) {
    const q = opts.search.trim();
    where.OR = [
      { tokenNumber: { contains: q, mode: 'insensitive' } },
      { guestName: { contains: q, mode: 'insensitive' } },
      { customer: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }
  const tokens = await prisma.token.findMany({
    where,
    include: staffTokenInclude,
    orderBy: opts.scope === 'all' ? { joinedAt: 'desc' } : { sequence: 'asc' },
    take: opts.limit ?? 300,
  });
  return tokens.map(presentTokenForStaff);
}
