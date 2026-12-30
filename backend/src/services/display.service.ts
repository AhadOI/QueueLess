import { prisma } from '../config/prisma';
import { findOrganisation } from './organisation.service';
import { operatingDayFor } from '../utils/time';

/**
 * Public waiting-room TV display payload.
 *
 * SECURITY: never returns any personal information (no customer names, emails
 * or phone numbers) — only token numbers, counter names and public queue
 * status. Accessible without login via a dedicated `/display/:slug` route.
 */
export async function getPublicDisplay(idOrSlug: string) {
  const org = await findOrganisation(idOrSlug);
  const today = operatingDayFor(org.timezone);

  const [counters, queues, recentlyCalled] = await Promise.all([
    prisma.counter.findMany({
      where: { organisationId: org.id, isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        status: true,
        currentToken: {
          select: {
            tokenNumber: true,
            status: true,
            calledAt: true,
            queue: { select: { name: true } },
          },
        },
      },
    }),
    prisma.queue.findMany({
      where: { organisationId: org.id, isArchived: false, service: { isActive: true } },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        status: true,
        tokens: {
          where: { operatingDay: today, status: 'WAITING' },
          orderBy: { sequence: 'asc' },
          take: 5,
          select: { tokenNumber: true },
        },
        _count: { select: { tokens: { where: { operatingDay: today, status: 'WAITING' } } } },
      },
    }),
    prisma.token.findMany({
      where: {
        organisationId: org.id,
        operatingDay: today,
        calledAt: { not: null },
        status: { in: ['CALLED', 'SERVING', 'COMPLETED'] },
      },
      orderBy: { calledAt: 'desc' },
      take: 8,
      select: {
        tokenNumber: true,
        status: true,
        calledAt: true,
        counter: { select: { name: true } },
        queue: { select: { name: true } },
      },
    }),
  ]);

  return {
    organisation: {
      id: org.id,
      slug: org.slug,
      name: org.name,
      organisationType: org.organisationType,
      timezone: org.timezone,
      announcement: org.displayAnnouncement,
    },
    serverTime: new Date().toISOString(),
    counters: counters.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      serving: c.currentToken
        ? {
            tokenNumber: c.currentToken.tokenNumber,
            status: c.currentToken.status,
            queueName: c.currentToken.queue.name,
            calledAt: c.currentToken.calledAt,
          }
        : null,
    })),
    recentlyCalled: recentlyCalled.map((t) => ({
      tokenNumber: t.tokenNumber,
      status: t.status,
      counterName: t.counter?.name ?? null,
      queueName: t.queue.name,
      calledAt: t.calledAt,
    })),
    queues: queues.map((q) => ({
      id: q.id,
      name: q.name,
      tokenPrefix: q.tokenPrefix,
      status: q.status,
      waitingCount: q._count.tokens,
      nextTokens: q.tokens.map((t) => t.tokenNumber),
    })),
  };
}
