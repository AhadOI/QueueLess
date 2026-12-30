import type { MemberRole } from '@prisma/client';
import { prisma, type Tx } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { forbidden, notFound } from '../utils/errors';

/**
 * Organisation-level authorisation.
 *
 * Global roles (CUSTOMER/STAFF/ADMIN) only decide which dashboard a user sees.
 * Every request that touches organisation data must ALSO pass one of these
 * membership checks, so an admin of Metro Bank can never read CityCare data.
 */

type Db = Tx | typeof prisma;

export async function getMembership(userId: string, organisationId: string, db: Db = prisma) {
  return db.organisationMember.findUnique({
    where: { userId_organisationId: { userId, organisationId } },
  });
}

/** Throws unless the user is an active member with one of `roles`. Returns the membership. */
export async function assertOrgRole(
  user: AuthUser,
  organisationId: string,
  roles: MemberRole[] = ['ADMIN', 'STAFF'],
  db: Db = prisma,
) {
  const m = await getMembership(user.id, organisationId, db);
  if (!m || !m.isActive || !roles.includes(m.role)) {
    throw forbidden(
      roles.length === 1 && roles[0] === 'ADMIN'
        ? 'Only organisation administrators can do that.'
        : 'You are not a member of this organisation.',
    );
  }
  return m;
}

export const assertOrgAdmin = (user: AuthUser, organisationId: string, db: Db = prisma) =>
  assertOrgRole(user, organisationId, ['ADMIN'], db);

/**
 * Staff may only operate counters they are assigned to. Organisation admins
 * may operate every counter in their organisation.
 */
export async function assertCounterAccess(user: AuthUser, counterId: string, db: Db = prisma) {
  const counter = await db.counter.findUnique({ where: { id: counterId } });
  if (!counter) throw notFound('Counter');
  const m = await assertOrgRole(user, counter.organisationId, ['ADMIN', 'STAFF'], db);
  if (m.role === 'ADMIN') return { counter, membership: m };
  const assignment = await db.counterAssignment.findUnique({
    where: { counterId_staffUserId: { counterId, staffUserId: user.id } },
  });
  if (!assignment) throw forbidden('You are not assigned to this counter.');
  return { counter, membership: m };
}

/**
 * Staff may act on tokens of a queue if an assigned counter serves that queue.
 * Admins may act on any queue in their organisation.
 */
export async function assertQueueOperator(user: AuthUser, queueId: string, db: Db = prisma) {
  const queue = await db.queue.findUnique({ where: { id: queueId } });
  if (!queue) throw notFound('Queue');
  const m = await assertOrgRole(user, queue.organisationId, ['ADMIN', 'STAFF'], db);
  if (m.role === 'ADMIN') return { queue, membership: m };
  const link = await db.counterQueue.findFirst({
    where: { queueId, counter: { assignments: { some: { staffUserId: user.id } } } },
  });
  if (!link) throw forbidden('None of your counters serve this queue.');
  return { queue, membership: m };
}
