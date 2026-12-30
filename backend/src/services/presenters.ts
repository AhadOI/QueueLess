import type { Token, User } from '@prisma/client';

/**
 * Presenters decide exactly which fields leave the API. Password hashes and
 * internal bookkeeping never do; contact details are only shown to staff.
 */

export function presentUser(u: Pick<User, 'id' | 'name' | 'email' | 'phone' | 'role' | 'createdAt'>) {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, createdAt: u.createdAt };
}

type TokenLike = Token & {
  customer?: Pick<User, 'id' | 'name' | 'email' | 'phone'> | null;
  counter?: { id: string; name: string } | null;
  queue?: { id: string; name: string; tokenPrefix?: string; service?: { id: string; name: string } | null } | null;
};

/** Token as seen by staff of the owning organisation. */
export function presentTokenForStaff(t: TokenLike) {
  return {
    id: t.id,
    tokenNumber: t.tokenNumber,
    sequence: t.sequence,
    status: t.status,
    joiningType: t.joiningType,
    queueId: t.queueId,
    queueName: t.queue?.name ?? null,
    serviceName: t.queue?.service?.name ?? null,
    counterId: t.counterId,
    counterName: t.counter?.name ?? null,
    customerName: t.customer?.name ?? t.guestName ?? 'Walk-in customer',
    customerPhone: t.customer?.phone ?? t.guestPhone ?? null,
    isRegisteredCustomer: Boolean(t.customerId),
    recallCount: t.recallCount,
    cancelReason: t.cancelReason,
    operatingDay: t.operatingDay,
    joinedAt: t.joinedAt,
    calledAt: t.calledAt,
    serviceStartedAt: t.serviceStartedAt,
    completedAt: t.completedAt,
    skippedAt: t.skippedAt,
    cancelledAt: t.cancelledAt,
  };
}

/** Token as seen by its owner (customer). */
export function presentTokenForCustomer(t: TokenLike) {
  const { customerName: _n, customerPhone: _p, isRegisteredCustomer: _r, ...rest } = presentTokenForStaff(t);
  return rest;
}
