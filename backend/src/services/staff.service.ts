import type { MemberRole } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { badRequest, conflict, notFound } from '../utils/errors';
import { assertOrgAdmin } from './access.service';
import { hashPassword } from './auth.service';
import { operatingDayFor } from '../utils/time';
import { emitOrgChanged } from '../sockets/emitter';

async function presentMembers(organisationId: string, memberIds?: string[]) {
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
  const members = await prisma.organisationMember.findMany({
    where: { organisationId, ...(memberIds ? { id: { in: memberIds } } : {}) },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          counterAssignments: { where: { counter: { organisationId } }, select: { counter: { select: { id: true, name: true } } } },
        },
      },
    },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  });
  const today = operatingDayFor(org.timezone);
  const served = await prisma.token.groupBy({
    by: ['servedByUserId'],
    where: { organisationId, operatingDay: today, status: 'COMPLETED', servedByUserId: { in: members.map((m) => m.userId) } },
    _count: true,
  });
  return members.map((m) => ({
    id: m.id,
    userId: m.userId,
    role: m.role,
    isActive: m.isActive && m.user.isActive,
    name: m.user.name,
    email: m.user.email,
    phone: m.user.phone,
    lastLoginAt: m.user.lastLoginAt,
    createdAt: m.createdAt,
    counters: m.user.counterAssignments.map((a) => a.counter),
    servedToday: served.find((s) => s.servedByUserId === m.userId)?._count ?? 0,
  }));
}

export async function listStaff(user: AuthUser, organisationId: string) {
  await assertOrgAdmin(user, organisationId);
  return presentMembers(organisationId);
}

async function validateCounters(organisationId: string, counterIds?: string[]) {
  if (!counterIds?.length) return;
  const n = await prisma.counter.count({ where: { id: { in: counterIds }, organisationId } });
  if (n !== new Set(counterIds).size) throw badRequest('One or more counters do not belong to this organisation.');
}

export async function createStaff(
  user: AuthUser,
  data: { organisationId: string; name: string; email: string; phone?: string | null; password: string; role: MemberRole; counterIds?: string[] },
) {
  await assertOrgAdmin(user, data.organisationId);
  await validateCounters(data.organisationId, data.counterIds);
  const email = data.email.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) {
    throw conflict('EMAIL_TAKEN', 'An account with this email already exists. Use a different email for the staff account.');
  }
  const passwordHash = await hashPassword(data.password);
  const member = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { name: data.name.trim(), email, phone: data.phone || null, passwordHash, role: data.role === 'ADMIN' ? 'ADMIN' : 'STAFF' },
    });
    const m = await tx.organisationMember.create({ data: { userId: u.id, organisationId: data.organisationId, role: data.role } });
    if (data.counterIds?.length) {
      await tx.counterAssignment.createMany({ data: [...new Set(data.counterIds)].map((counterId) => ({ counterId, staffUserId: u.id })) });
    }
    return m;
  });
  emitOrgChanged(data.organisationId, 'staff-created');
  return (await presentMembers(data.organisationId, [member.id]))[0];
}

export async function updateStaff(
  user: AuthUser,
  memberId: string,
  data: { name?: string; phone?: string | null; role?: MemberRole; isActive?: boolean; counterIds?: string[]; password?: string },
) {
  const member = await prisma.organisationMember.findUnique({ where: { id: memberId }, include: { user: true } });
  if (!member) throw notFound('Staff member');
  await assertOrgAdmin(user, member.organisationId);
  await validateCounters(member.organisationId, data.counterIds);

  const demotingOrDeactivatingAdmin = member.role === 'ADMIN' && (data.role === 'STAFF' || data.isActive === false);
  if (demotingOrDeactivatingAdmin) {
    const admins = await prisma.organisationMember.count({ where: { organisationId: member.organisationId, role: 'ADMIN', isActive: true } });
    if (admins <= 1) throw conflict('LAST_ADMIN', 'An organisation must keep at least one active administrator.');
  }

  await prisma.$transaction(async (tx) => {
    await tx.organisationMember.update({
      where: { id: memberId },
      data: { ...(data.role ? { role: data.role } : {}), ...(data.isActive !== undefined ? { isActive: data.isActive } : {}) },
    });
    const otherActive = await tx.organisationMember.count({ where: { userId: member.userId, isActive: true, id: { not: memberId } } });
    const willBeActive = data.isActive ?? member.isActive;
    const revokeSessions = data.isActive === false || data.role !== undefined || data.password !== undefined;
    await tx.user.update({
      where: { id: member.userId },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
        ...(data.role ? { role: data.role === 'ADMIN' ? 'ADMIN' : 'STAFF' } : {}),
        ...(data.password ? { passwordHash: await hashPassword(data.password) } : {}),
        // A staff account with no remaining active memberships is deactivated entirely.
        ...(data.isActive !== undefined ? { isActive: willBeActive || otherActive > 0 } : {}),
        ...(revokeSessions && member.userId !== user.id ? { tokenVersion: { increment: 1 } } : {}),
      },
    });
    if (data.counterIds) {
      await tx.counterAssignment.deleteMany({ where: { staffUserId: member.userId, counter: { organisationId: member.organisationId } } });
      await tx.counterAssignment.createMany({ data: [...new Set(data.counterIds)].map((counterId) => ({ counterId, staffUserId: member.userId })) });
    }
  });
  emitOrgChanged(member.organisationId, 'staff-updated');
  return (await presentMembers(member.organisationId, [memberId]))[0];
}

export async function staffActivity(user: AuthUser, memberId: string, limit = 100) {
  const member = await prisma.organisationMember.findUnique({ where: { id: memberId } });
  if (!member) throw notFound('Staff member');
  await assertOrgAdmin(user, member.organisationId);
  return prisma.queueEvent.findMany({
    where: { organisationId: member.organisationId, staffUserId: member.userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: { queue: { select: { name: true } }, counter: { select: { name: true } }, token: { select: { tokenNumber: true } } },
  });
}
