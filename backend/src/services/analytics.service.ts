import { prisma } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { assertOrgAdmin, assertOrgRole } from './access.service';
import { operatingDayFor } from '../utils/time';
import { counterPerformance } from './counter.service';

/**
 * Real database-driven analytics. Every metric is aggregated from `tokens`
 * and `queue_events` — zero hardcoded numbers.
 */

const round1 = (n: number | null | undefined) => (n == null || Number.isNaN(Number(n)) ? null : Math.round(Number(n) * 10) / 10);

export async function getOverview(user: AuthUser, organisationId: string, days = 30) {
  await assertOrgRole(user, organisationId);
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
  const today = operatingDayFor(org.timezone);
  const since = new Date(Date.now() - days * 86400000);
  const weekSince = new Date(Date.now() - 7 * 86400000);

  const [todayCounts, periodCounts, activeQueues, totalCounters, openCounters, timing, recentEvents] = await Promise.all([
    prisma.token.groupBy({ by: ['status'], where: { organisationId, operatingDay: today }, _count: true }),
    prisma.token.groupBy({ by: ['status'], where: { organisationId, joinedAt: { gte: since } }, _count: true }),
    prisma.queue.count({ where: { organisationId, isArchived: false, status: 'OPEN' } }),
    prisma.counter.count({ where: { organisationId, isActive: true } }),
    prisma.counter.count({ where: { organisationId, isActive: true, status: 'OPEN' } }),
    prisma.$queryRaw<{ avg_wait: number | null; avg_service: number | null; week_served: bigint }[]>`
      SELECT
        AVG(EXTRACT(EPOCH FROM (called_at - joined_at)) / 60) FILTER (WHERE called_at IS NOT NULL) AS avg_wait,
        AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60)
          FILTER (WHERE status = 'COMPLETED' AND service_started_at IS NOT NULL AND completed_at IS NOT NULL) AS avg_service,
        COUNT(*) FILTER (WHERE status = 'COMPLETED' AND joined_at >= ${weekSince}) AS week_served
      FROM tokens
      WHERE organisation_id = ${organisationId}::uuid AND joined_at >= ${since}`,
    prisma.queueEvent.findMany({
      where: { organisationId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: {
        queue: { select: { name: true } },
        counter: { select: { name: true } },
        token: { select: { tokenNumber: true } },
        staff: { select: { name: true } },
      },
    }),
  ]);

  const by = (arr: { status: string; _count: number }[], s: string) => arr.find((x) => x.status === s)?._count ?? 0;
  const periodTotal = periodCounts.reduce((s, x) => s + x._count, 0);
  const periodCancelled = by(periodCounts, 'CANCELLED');
  const periodCompleted = by(periodCounts, 'COMPLETED');
  const periodNoShow = by(periodCounts, 'NO_SHOW');

  return {
    rangeDays: days,
    today: {
      operatingDay: today,
      served: by(todayCounts, 'COMPLETED'),
      waiting: by(todayCounts, 'WAITING'),
      inService: by(todayCounts, 'CALLED') + by(todayCounts, 'SERVING'),
      skipped: by(todayCounts, 'SKIPPED'),
      cancelled: by(todayCounts, 'CANCELLED'),
      noShow: by(todayCounts, 'NO_SHOW'),
      totalIssued: todayCounts.reduce((s, x) => s + x._count, 0),
    },
    period: {
      totalIssued: periodTotal,
      completed: periodCompleted,
      servedThisWeek: Number(timing[0]?.week_served ?? 0),
      cancelled: periodCancelled,
      noShow: periodNoShow,
      cancellationRate: periodTotal ? Math.round((periodCancelled / periodTotal) * 1000) / 10 : 0,
      avgWaitMinutes: round1(timing[0]?.avg_wait),
      avgServiceMinutes: round1(timing[0]?.avg_service),
    },
    resources: { activeQueues, totalCounters, openCounters },
    recentActivity: recentEvents.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      queueName: e.queue?.name ?? null,
      counterName: e.counter?.name ?? null,
      tokenNumber: e.token?.tokenNumber ?? null,
      staffName: e.staff?.name ?? null,
      metadata: e.metadata,
      createdAt: e.createdAt,
    })),
  };
}

/** Daily volume, weekly volume, peak hours and per-queue breakdown. */
export async function getQueueAnalytics(user: AuthUser, organisationId: string, days = 30) {
  await assertOrgAdmin(user, organisationId);
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
  const since = new Date(Date.now() - days * 86400000);
  const tz = org.timezone;

  const [daily, weekly, peakHours, byQueue] = await Promise.all([
    prisma.$queryRaw<{ day: string; served: bigint; cancelled: bigint; total: bigint; avg_wait: number | null }[]>`
      SELECT operating_day AS day,
        COUNT(*) FILTER (WHERE status = 'COMPLETED') AS served,
        COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
        COUNT(*) AS total,
        AVG(EXTRACT(EPOCH FROM (called_at - joined_at)) / 60) FILTER (WHERE called_at IS NOT NULL) AS avg_wait
      FROM tokens
      WHERE organisation_id = ${organisationId}::uuid AND joined_at >= ${since}
      GROUP BY operating_day
      ORDER BY operating_day ASC`,
    prisma.$queryRaw<{ week: string; served: bigint; total: bigint }[]>`
      SELECT TO_CHAR(DATE_TRUNC('week', joined_at AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS week,
        COUNT(*) FILTER (WHERE status = 'COMPLETED') AS served,
        COUNT(*) AS total
      FROM tokens
      WHERE organisation_id = ${organisationId}::uuid AND joined_at >= ${new Date(Date.now() - Math.max(days, 84) * 86400000)}
      GROUP BY 1
      ORDER BY 1 ASC`,
    prisma.$queryRaw<{ hour: number; count: bigint }[]>`
      SELECT EXTRACT(HOUR FROM joined_at AT TIME ZONE ${tz})::int AS hour, COUNT(*) AS count
      FROM tokens
      WHERE organisation_id = ${organisationId}::uuid AND joined_at >= ${since}
      GROUP BY 1
      ORDER BY 1 ASC`,
    prisma.$queryRaw<
      { queue_id: string; name: string; total: bigint; served: bigint; cancelled: bigint; avg_wait: number | null; avg_service: number | null }[]
    >`
      SELECT q.id AS queue_id, q.name,
        COUNT(t.id) AS total,
        COUNT(t.id) FILTER (WHERE t.status = 'COMPLETED') AS served,
        COUNT(t.id) FILTER (WHERE t.status = 'CANCELLED') AS cancelled,
        AVG(EXTRACT(EPOCH FROM (t.called_at - t.joined_at)) / 60) FILTER (WHERE t.called_at IS NOT NULL) AS avg_wait,
        AVG(EXTRACT(EPOCH FROM (t.completed_at - t.service_started_at)) / 60)
          FILTER (WHERE t.status = 'COMPLETED' AND t.service_started_at IS NOT NULL) AS avg_service
      FROM queues q
      LEFT JOIN tokens t ON t.queue_id = q.id AND t.joined_at >= ${since}
      WHERE q.organisation_id = ${organisationId}::uuid AND q.is_archived = false
      GROUP BY q.id, q.name
      ORDER BY q.name`,
  ]);

  const peakMap = new Map(peakHours.map((r) => [r.hour, Number(r.count)]));
  return {
    rangeDays: days,
    daily: daily.map((r) => ({
      day: r.day,
      served: Number(r.served),
      cancelled: Number(r.cancelled),
      total: Number(r.total),
      avgWaitMinutes: round1(r.avg_wait),
    })),
    weekly: weekly.map((r) => ({ week: r.week, served: Number(r.served), total: Number(r.total) })),
    peakHours: Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      count: peakMap.get(hour) ?? 0,
    })),
    byQueue: byQueue.map((r) => ({
      queueId: r.queue_id,
      name: r.name,
      total: Number(r.total),
      served: Number(r.served),
      cancelled: Number(r.cancelled),
      cancellationRate: Number(r.total) ? Math.round((Number(r.cancelled) / Number(r.total)) * 1000) / 10 : 0,
      avgWaitMinutes: round1(r.avg_wait),
      avgServiceMinutes: round1(r.avg_service),
    })),
  };
}

export const getCounterAnalytics = (user: AuthUser, organisationId: string, days = 30) =>
  counterPerformance(user, organisationId, days);
