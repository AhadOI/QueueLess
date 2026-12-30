import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { forbidden, notFound } from '../utils/errors';
import { getMembership } from './access.service';
import { loadQueueSnapshot, positionInSnapshot, publicQueueSummary } from './queueState.service';
import { presentTokenForCustomer, presentTokenForStaff } from './presenters';
import { staffTokenInclude } from './queueAdmin.service';
import { operatingDayFor } from '../utils/time';

/** Read-only token queries for customers and staff. */

async function loadTokenForViewer(tokenId: string, viewer: AuthUser) {
  const token = await prisma.token.findUnique({
    where: { id: tokenId },
    include: {
      ...staffTokenInclude,
      organisation: { select: { id: true, name: true, slug: true, address: true, city: true, allowCustomerCancel: true } },
    },
  });
  if (!token) throw notFound('Token');
  const isOwner = token.customerId === viewer.id;
  const membership = isOwner ? null : await getMembership(viewer.id, token.organisationId);
  const isStaff = Boolean(membership?.isActive);
  if (!isOwner && !isStaff) throw forbidden('You do not have access to this token.');
  return { token, isStaff };
}

/** Full live tracking view for a single token. */
export async function getTokenDetail(tokenId: string, viewer: AuthUser) {
  const { token, isStaff } = await loadTokenForViewer(tokenId, viewer);
  const snapshot = await loadQueueSnapshot(token.queueId);
  const pos = positionInSnapshot(snapshot, token);
  const summary = publicQueueSummary(snapshot);
  const base = isStaff ? presentTokenForStaff(token) : presentTokenForCustomer(token);
  return {
    ...base,
    organisation: {
      id: token.organisation.id,
      name: token.organisation.name,
      slug: token.organisation.slug,
      address: token.organisation.address,
      city: token.organisation.city,
      allowCustomerCancel: token.organisation.allowCustomerCancel,
    },
    queueStatus: summary.status,
    position: pos.position,
    peopleAhead: pos.peopleAhead,
    estimatedWaitMinutes: pos.estimatedWaitMinutes,
    nowServing: summary.nowServing,
    activeCounters: summary.activeCounters,
    totalWaiting: summary.waitingCount,
    canCancel:
      ['WAITING', 'CALLED', 'SKIPPED'].includes(token.status) &&
      (isStaff || token.organisation.allowCustomerCancel),
  };
}

/** Lightweight position endpoint (`GET /api/tokens/:id/position`). */
export async function getTokenPosition(tokenId: string, viewer: AuthUser) {
  const d = await getTokenDetail(tokenId, viewer);
  return {
    tokenId: d.id,
    tokenNumber: d.tokenNumber,
    status: d.status,
    queueStatus: d.queueStatus,
    counterName: d.counterName,
    position: d.position,
    peopleAhead: d.peopleAhead,
    estimatedWaitMinutes: d.estimatedWaitMinutes,
    nowServing: d.nowServing,
    activeCounters: d.activeCounters,
    totalWaiting: d.totalWaiting,
  };
}

/** Customer's active and historical tokens. */
export async function getCustomerTokens(userId: string) {
  const all = await prisma.token.findMany({
    where: { customerId: userId },
    include: {
      ...staffTokenInclude,
      organisation: { select: { id: true, name: true, slug: true, city: true, allowCustomerCancel: true } },
    },
    orderBy: { joinedAt: 'desc' },
    take: 100,
  });
  const activeRaw = all.filter((t) => ['WAITING', 'CALLED', 'SERVING', 'SKIPPED'].includes(t.status));
  const historyRaw = all.filter((t) => ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(t.status));

  // Load each referenced queue snapshot once.
  const queueIds = [...new Set(activeRaw.map((t) => t.queueId))];
  const snapshots = new Map(await Promise.all(queueIds.map(async (id) => [id, await loadQueueSnapshot(id)] as const)));

  const active = activeRaw.map((t) => {
    const snap = snapshots.get(t.queueId)!;
    const pos = positionInSnapshot(snap, t);
    const summary = publicQueueSummary(snap);
    return {
      ...presentTokenForCustomer(t),
      organisation: t.organisation,
      queueStatus: summary.status,
      position: pos.position,
      peopleAhead: pos.peopleAhead,
      estimatedWaitMinutes: pos.estimatedWaitMinutes,
      nowServing: summary.nowServing,
      activeCounters: summary.activeCounters,
      totalWaiting: summary.waitingCount,
      canCancel: ['WAITING', 'CALLED', 'SKIPPED'].includes(t.status) && t.organisation.allowCustomerCancel,
    };
  });
  const history = historyRaw.map((t) => ({ ...presentTokenForCustomer(t), organisation: t.organisation }));
  return { active, history };
}

/** Organisation-wide active tokens (admin monitor & staff search). */
export async function listOrganisationTokens(
  organisationId: string,
  opts: { scope: 'active' | 'today' | 'all'; queueId?: string; search?: string; limit?: number },
) {
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
  const today = operatingDayFor(org.timezone);
  const where: Prisma.TokenWhereInput = {
    organisationId,
    ...(opts.queueId ? { queueId: opts.queueId } : {}),
  };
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
    orderBy: opts.scope === 'all' ? { joinedAt: 'desc' } : [{ status: 'asc' }, { sequence: 'asc' }],
    take: opts.limit ?? 200,
  });
  return tokens.map(presentTokenForStaff);
}
