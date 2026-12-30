import type { Prisma, Token, TokenStatus } from '@prisma/client';
import { prisma, type Tx } from '../config/prisma';
import { ACTIVE_TOKEN_STATUSES, IN_SERVICE_STATUSES } from '../config/constants';
import { operatingDayFor } from '../utils/time';
import { estimateWaitMinutes, effectiveAverage } from './eta';
import { notFound } from '../utils/errors';

/**
 * Read-side of the queue engine: snapshots, positions and ETAs.
 *
 * Positions are always DERIVED from the token rows (never stored), so they can
 * never drift out of sync with reality:
 *
 *   peopleAhead(token) = number of WAITING tokens in the same queue and
 *                        operating day with a smaller sequence number.
 *
 * CALLED/SERVING tokens are not "ahead" of you (they already reached a counter)
 * but they do delay you, so they feed into the ETA model. SKIPPED tokens are
 * parked: they do not count as ahead and have no position until re-called.
 */

type Db = Tx | typeof prisma;

const queueInclude = {
  service: true,
  organisation: {
    select: { id: true, name: true, slug: true, timezone: true, approachingThreshold: true, isActive: true },
  },
  counters: { include: { counter: { select: { id: true, name: true, status: true, isActive: true } } } },
} satisfies Prisma.QueueInclude;

export type QueueWithRelations = Prisma.QueueGetPayload<{ include: typeof queueInclude }>;

export interface QueueSnapshot {
  queue: QueueWithRelations;
  day: string;
  waiting: Token[];
  inService: (Token & { counter: { id: string; name: string } | null })[];
  activeCounters: number;
  averageServiceMinutes: number;
}

async function observedServiceMinutes(queueId: string, db: Db): Promise<number[]> {
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const recent = await db.token.findMany({
    where: { queueId, status: 'COMPLETED', completedAt: { gte: since }, serviceStartedAt: { not: null } },
    orderBy: { completedAt: 'desc' },
    take: 20,
    select: { serviceStartedAt: true, completedAt: true },
  });
  return recent
    .map((t) => (t.completedAt!.getTime() - t.serviceStartedAt!.getTime()) / 60000)
    .filter((m) => m > 0 && m < 240);
}

export async function loadQueueSnapshot(queueId: string, db: Db = prisma): Promise<QueueSnapshot> {
  const queue = await db.queue.findUnique({ where: { id: queueId }, include: queueInclude });
  if (!queue) throw notFound('Queue');
  return buildSnapshot(queue, db);
}

export async function buildSnapshot(queue: QueueWithRelations, db: Db = prisma): Promise<QueueSnapshot> {
  const day = operatingDayFor(queue.organisation.timezone);
  const [waiting, inService, samples] = await Promise.all([
    db.token.findMany({
      where: { queueId: queue.id, operatingDay: day, status: 'WAITING' },
      orderBy: { sequence: 'asc' },
    }),
    db.token.findMany({
      where: { queueId: queue.id, status: { in: [...IN_SERVICE_STATUSES] } },
      orderBy: { calledAt: 'desc' },
      include: { counter: { select: { id: true, name: true } } },
    }),
    observedServiceMinutes(queue.id, db),
  ]);
  const activeCounters = queue.counters.filter((c) => c.counter.isActive && c.counter.status === 'OPEN').length;
  return {
    queue,
    day,
    waiting,
    inService,
    activeCounters,
    averageServiceMinutes: effectiveAverage(queue.service.averageServiceTime, samples),
  };
}

export function etaFor(snapshot: QueueSnapshot, ahead: number): number {
  return estimateWaitMinutes({
    ahead,
    averageServiceMinutes: snapshot.averageServiceMinutes,
    activeCounters: snapshot.activeCounters,
    inService: snapshot.inService.map((t) => ({
      status: t.status as 'CALLED' | 'SERVING',
      calledAt: t.calledAt,
      serviceStartedAt: t.serviceStartedAt,
    })),
  });
}

export interface TokenPosition {
  position: number | null; // 1-based place among waiting tokens
  peopleAhead: number | null;
  estimatedWaitMinutes: number | null;
}

export function positionInSnapshot(snapshot: QueueSnapshot, token: Pick<Token, 'id' | 'status'>): TokenPosition {
  if (token.status !== 'WAITING') {
    const atCounter = token.status === 'CALLED' || token.status === 'SERVING';
    return { position: atCounter ? 0 : null, peopleAhead: atCounter ? 0 : null, estimatedWaitMinutes: atCounter ? 0 : null };
  }
  const idx = snapshot.waiting.findIndex((t) => t.id === token.id);
  if (idx === -1) return { position: null, peopleAhead: null, estimatedWaitMinutes: null };
  return { position: idx + 1, peopleAhead: idx, estimatedWaitMinutes: etaFor(snapshot, idx) };
}

/** Public, privacy-safe summary of a queue (no customer data). */
export function publicQueueSummary(snapshot: QueueSnapshot) {
  const { queue } = snapshot;
  const activeCount = snapshot.waiting.length + snapshot.inService.length;
  const nowServing = snapshot.inService.map((t) => ({
    tokenNumber: t.tokenNumber,
    status: t.status,
    counterName: t.counter?.name ?? null,
    calledAt: t.calledAt,
  }));
  return {
    id: queue.id,
    name: queue.name,
    tokenPrefix: queue.tokenPrefix,
    status: queue.status,
    organisationId: queue.organisationId,
    serviceId: queue.serviceId,
    serviceName: queue.service.name,
    serviceDescription: queue.service.description,
    serviceActive: queue.service.isActive,
    remoteJoiningEnabled: queue.service.remoteJoiningEnabled,
    walkInEnabled: queue.service.walkInEnabled,
    maxCapacity: queue.maxCapacity,
    isFull: queue.maxCapacity != null && activeCount >= queue.maxCapacity,
    waitingCount: snapshot.waiting.length,
    inServiceCount: snapshot.inService.length,
    nowServing,
    nextTokenNumbers: snapshot.waiting.slice(0, 3).map((t) => t.tokenNumber),
    activeCounters: snapshot.activeCounters,
    noCountersOpen: snapshot.activeCounters === 0,
    averageServiceMinutes: snapshot.averageServiceMinutes,
    /** ETA for someone joining right now. */
    estimatedWaitMinutes: etaFor(snapshot, snapshot.waiting.length),
    operatingDay: snapshot.day,
  };
}

export type PublicQueueSummary = ReturnType<typeof publicQueueSummary>;

export async function getPublicQueueSummary(queueId: string) {
  return publicQueueSummary(await loadQueueSnapshot(queueId));
}

/** Summaries for many queues (used by organisation pages and lists). */
export async function summariseQueues(where: Prisma.QueueWhereInput) {
  const queues = await prisma.queue.findMany({ where, include: queueInclude, orderBy: { createdAt: 'asc' } });
  const snapshots = await Promise.all(queues.map((q) => buildSnapshot(q)));
  return snapshots.map(publicQueueSummary);
}

/** Count of tokens occupying capacity today. */
export async function activeTokenCount(queueId: string, day: string, db: Db = prisma) {
  return db.token.count({
    where: { queueId, operatingDay: day, status: { in: [...ACTIVE_TOKEN_STATUSES] as TokenStatus[] } },
  });
}
