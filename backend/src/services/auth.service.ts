import bcrypt from 'bcryptjs';
import type { OrganisationType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { conflict, unauthorized, badRequest } from '../utils/errors';
import { signSession } from '../middleware/auth';
import { presentUser } from './presenters';
import { uniqueSlug, defaultOperatingHours } from './organisation.service';

const BCRYPT_ROUNDS = 12;
/** Used to keep login timing constant when the email does not exist. */
const DUMMY_HASH = bcrypt.hashSync('queueless-timing-equaliser', 10);

export const hashPassword = (plain: string) => bcrypt.hash(plain, BCRYPT_ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

const normaliseEmail = (e: string) => e.trim().toLowerCase();

export async function registerCustomer(input: { name: string; email: string; phone?: string | null; password: string }) {
  const email = normaliseEmail(input.email);
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) throw conflict('EMAIL_TAKEN', 'An account with this email already exists. Try signing in instead.');
  const user = await prisma.user.create({
    data: {
      name: input.name.trim(),
      email,
      phone: input.phone || null,
      passwordHash: await hashPassword(input.password),
      role: 'CUSTOMER',
    },
  });
  return { user: presentUser(user), token: signSession(user.id, user.tokenVersion) };
}

export async function registerOrganisation(input: {
  name: string;
  email: string;
  phone?: string | null;
  password: string;
  organisation: {
    name: string;
    organisationType: OrganisationType;
    description?: string | null;
    address?: string | null;
    city?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    timezone?: string;
  };
}) {
  const email = normaliseEmail(input.email);
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
  const passwordHash = await hashPassword(input.password);
  const slug = await uniqueSlug(input.organisation.name);

  const { user, organisation } = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { name: input.name.trim(), email, phone: input.phone || null, passwordHash, role: 'ADMIN' },
    });
    const organisation = await tx.organisation.create({
      data: {
        ...input.organisation,
        slug,
        contactEmail: input.organisation.contactEmail || email,
        operatingHours: defaultOperatingHours() as unknown as Prisma.InputJsonValue,
        timezone: input.organisation.timezone ?? 'UTC',
      },
    });
    await tx.organisationMember.create({ data: { userId: user.id, organisationId: organisation.id, role: 'ADMIN' } });
    return { user, organisation };
  });
  return { user: presentUser(user), organisation, token: signSession(user.id, user.tokenVersion) };
}

export async function login(emailRaw: string, password: string) {
  const email = normaliseEmail(emailRaw);
  const user = await prisma.user.findUnique({ where: { email } });
  // Same message for unknown email and wrong password (no account enumeration).
  const valid = user ? await verifyPassword(password, user.passwordHash) : await bcrypt.compare(password, DUMMY_HASH);
  if (!user || !valid) throw unauthorized('Incorrect email or password.');
  if (!user.isActive) throw unauthorized('This account has been deactivated. Please contact your administrator.');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { user: presentUser(user), token: signSession(user.id, user.tokenVersion) };
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      memberships: {
        where: { isActive: true, organisation: { isActive: true } },
        include: { organisation: { select: { id: true, name: true, slug: true, organisationType: true } } },
      },
    },
  });
  const stats = await prisma.token.groupBy({ by: ['status'], where: { customerId: userId }, _count: true });
  const count = (s: string) => stats.find((x) => x.status === s)?._count ?? 0;
  return {
    ...presentUser(user),
    memberships: user.memberships.map((m) => ({
      id: m.id,
      role: m.role,
      organisation: m.organisation,
    })),
    stats: {
      totalVisits: stats.reduce((s, x) => s + x._count, 0),
      completed: count('COMPLETED'),
      cancelled: count('CANCELLED'),
      noShow: count('NO_SHOW'),
    },
  };
}

export async function updateProfile(userId: string, data: { name?: string; phone?: string | null }) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { ...(data.name ? { name: data.name.trim() } : {}), ...(data.phone !== undefined ? { phone: data.phone || null } : {}) },
  });
  return presentUser(user);
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(currentPassword, user.passwordHash))) throw badRequest('Your current password is incorrect.');
  // Bumping tokenVersion signs out every other session.
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(newPassword), tokenVersion: { increment: 1 } },
  });
  return signSession(updated.id, updated.tokenVersion);
}

export async function logoutEverywhere(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
}
