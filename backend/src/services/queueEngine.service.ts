import { Prisma, type JoiningType, type QueueEventType, type Token } from '@prisma/client';
import { prisma, type Tx } from '../config/prisma';
import type { AuthUser } from '../middleware/auth';
import { conflict, forbidden, notFound } from '../utils/errors';
import { isWithinOperatingHours, operatingDayFor, type OperatingHours } from '../utils/time';
import { formatTokenNumber } from '../utils/token';
import { assertTransition, type TokenAction } from './tokenStateMachine';
import { assertCounterAccess, assertQueueOperator, getMembership } from './access.service';
import { activeTokenCount, loadQueueSnapshot, positionInSnapshot } from './queueState.service';
import { notifySafe } from './notification.service';
import { emitDisplayCall, emitQueueChanged, emitTokenChanged, emitOrgChanged } from '../sockets/emitter';

/**
 * =============================================================================
 * QUEUE ENGINE — write side
 * =============================================================================
 *
 * Every operation that changes queue state runs inside a database transaction
 * and takes row-level locks so that concurrent requests are serialised by
 * PostgreSQL itself — never by the frontend.
 *
 *  • Joining      → `SELECT … FROM queues … FOR UPDATE` serialises token
 *                   generation per queue. The (queue, day, sequence) unique
 *                   constraint is the final backstop against duplicates.
 *  • Call next    → locks the counter row (one action per counter at a time),
 *                   then claims the oldest WAITING token with
 *                   `FOR UPDATE SKIP LOCKED`. Two counters calling at the same
 *                   instant therefore receive *different* tokens.
 *  • Token action → lock order is always counter → token to avoid deadlocks,
 *                   and the state machine validates the transition after the
 *                   lock is held (so the status we check is the status we
 *                   change).
 *
 * Side effects (socket events, notifications) run only AFTER commit, so
 * clients are never told about a change that was rolled back.
 * =============================================================================
 */

async function lockQueue(tx: Tx, queueId: string) {
  await tx.$queryRaw`SELECT id FROM queues WHERE id = ${queueId}::uuid FOR UPDATE`;
}
async function lockCounter(tx: Tx, counterId: string) {
  await tx.$queryRaw`SELECT id FROM counters WHERE id = ${counterId}::uuid FOR UPDATE`;
}
async function lockToken(tx: Tx, tokenId: string) {
  await tx.$queryRaw`SELECT id FROM tokens WHERE id = ${tokenId}::uuid FOR UPDATE`;
}

async function logEvent(
  tx: Tx,
  data: {
    organisationId: string;
    eventType: QueueEventType;
    queueId?: string | null;
    tokenId?: string | null;
    counterId?: string | null;
    staffUserId?: string | null;
    metadata?: Prisma.InputJsonValue;
  },
) {
  await tx.queueEvent.create({ data });
}

/** Runs a transaction and maps lock/serialization failures to a friendly 409. */
async function runTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(fn, { timeout: 15000, maxWait: 10000 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2034') throw conflict('CONFLICT_RETRY', 'The queue changed at the same moment. Please try again.');
      if (err.code === 'P2002') throw conflict('DUPLICATE', 'This request conflicts with an existing token.');
    }
    throw err;
  }
}

// -----------------------------------------------------------------------------
// Joining
// -----------------------------------------------------------------------------

export interface JoinInput {
  queueId: string;
  joiningType: JoiningType;
  customerId?: string | null;
  guestName?: string | null;
  guestPhone?: string | null;
  /** Staff member registering a walk-in (bypasses customer-facing toggles). */
  staffUserId?: string | null;
}

export async function joinQueue(input: JoinInput): Promise<Token> {
  const token = await runTx(async (tx) => {
    // 1. Serialise all joins for this queue.
    await lockQueue(tx, input.queueId);
    const queue = await tx.queue.findUnique({
      where: { id: input.queueId },
      include: { service: true, organisation: true },
    });
    if (!queue || queue.isArchived) throw notFound('Queue');
    const { service, organisation } = queue;

    // 2. Business rules.
    if (!organisation.isActive || !service.isActive) {
      throw conflict('SERVICE_UNAVAILABLE', `${service.name} is not available at the moment.`);
    }
    if (queue.status === 'PAUSED') {
      throw conflict('QUEUE_PAUSED', `The ${queue.name} queue is temporarily paused. Please try again shortly.`);
    }
    if (queue.status === 'CLOSED') {
      throw conflict('QUEUE_CLOSED', `The ${queue.name} queue is closed and not accepting new customers.`);
    }
    const byStaff = Boolean(input.staffUserId);
    if (!byStaff) {
      if (input.joiningType === 'REMOTE' && !service.remoteJoiningEnabled) {
        throw conflict('REMOTE_DISABLED', `${service.name} does not accept remote joining. Please register at the desk.`);
      }
      if (input.joiningType === 'WALK_IN' && !service.walkInEnabled) {
        throw conflict('WALK_IN_DISABLED', `${service.name} does not accept walk-in registration.`);
      }
    }
    const hours = (queue.operatingHours ?? organisation.operatingHours) as OperatingHours | null;
    if (organisation.enforceOperatingHours && !isWithinOperatingHours(hours, organisation.timezone)) {
      throw conflict('OUTSIDE_HOURS', `${organisation.name} is outside its operating hours right now.`);
    }

    // 3. Operating-day rollover: the sequence restarts at 1 each new day.
    const today = operatingDayFor(organisation.timezone);
    let next = queue.nextTokenNumber;
    if (queue.operatingDay !== today) next = 1;

    // 4. One active token per customer per queue.
    if (input.customerId) {
      const existing = await tx.token.findFirst({
        where: {
          queueId: queue.id,
          customerId: input.customerId,
          status: { in: ['WAITING', 'CALLED', 'SERVING', 'SKIPPED'] },
        },
      });
      if (existing) {
        throw conflict('ALREADY_IN_QUEUE', `You already hold token ${existing.tokenNumber} in this queue.`, {
          tokenId: existing.id,
        });
      }
    }

    // 5. Capacity.
    if (queue.maxCapacity != null) {
      const active = await activeTokenCount(queue.id, today, tx);
      if (active >= queue.maxCapacity) {
        throw conflict('QUEUE_FULL', `The ${queue.name} queue is full right now. Please try again later.`);
      }
    }

    // 6. Issue the token and advance the sequence (still holding the lock).
    const created = await tx.token.create({
      data: {
        organisationId: queue.organisationId,
        queueId: queue.id,
        customerId: input.customerId ?? null,
        guestName: input.guestName ?? null,
        guestPhone: input.guestPhone ?? null,
        sequence: next,
        tokenNumber: formatTokenNumber(queue.tokenPrefix, next),
        operatingDay: today,
        joiningType: input.joiningType,
        joinedAt: new Date(),
      },
    });
    await tx.queue.update({
      where: { id: queue.id },
      data: { nextTokenNumber: next + 1, operatingDay: today },
    });
    await logEvent(tx, {
      organisationId: queue.organisationId,
      queueId: queue.id,
      tokenId: created.id,
      staffUserId: input.staffUserId ?? null,
      eventType: 'TOKEN_JOINED',
      metadata: { tokenNumber: created.tokenNumber, joiningType: input.joiningType, byStaff },
    });
    return created;
  });

  // After commit: notifications & live updates.
  const snapshot = await loadQueueSnapshot(token.queueId);
  const pos = positionInSnapshot(snapshot, token);
  if (token.customerId) {
    await prisma.token.update({ where: { id: token.id }, data: { lastNotifiedAhead: pos.peopleAhead } });
    notifySafe({
      userId: token.customerId,
      tokenId: token.id,
      type: 'TOKEN_CREATED',
      title: `Token ${token.tokenNumber} confirmed`,
      message: `You joined ${snapshot.queue.name} at ${snapshot.queue.organisation.name}. ${
        pos.peopleAhead ?? 0
      } ahead of you · approx. ${pos.estimatedWaitMinutes ?? 0} min (estimate).`,
    });
  }
  afterQueueChange(token.organisationId, token.queueId, 'token-joined');
  return token;
}

// -----------------------------------------------------------------------------
// Calling
// -----------------------------------------------------------------------------

/** Calls the next eligible WAITING token for a counter. */
export async function callNext(counterId: string, actor: AuthUser): Promise<Token> {
  await assertCounterAccess(actor, counterId);

  const { token, counterName } = await runTx(async (tx) => {
    await lockCounter(tx, counterId);
    const counter = await tx.counter.findUnique({
      where: { id: counterId },
      include: { queues: { include: { queue: true } }, organisation: true, currentToken: true },
    });
    if (!counter) throw notFound('Counter');
    assertCounterOperational(counter);
    await assertCounterFree(tx, counter);

    const today = operatingDayFor(counter.organisation.timezone);
    const eligibleQueueIds = counter.queues
      .map((cq) => cq.queue)
      .filter((q) => !q.isArchived && q.status !== 'PAUSED')
      .map((q) => q.id);
    if (counter.queues.length === 0) {
      throw conflict('NO_QUEUES', `${counter.name} is not linked to any queue. Ask an administrator to assign one.`);
    }
    if (eligibleQueueIds.length === 0) {
      throw conflict('QUEUES_PAUSED', 'All queues served by this counter are paused.');
    }

    // Claim the oldest waiting token. SKIP LOCKED means a token another
    // counter is claiming right now is invisible to us, so two counters can
    // never claim the same customer.
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT t.id FROM tokens t
      WHERE t.queue_id = ANY(${eligibleQueueIds}::uuid[])
        AND t.status = 'WAITING'
        AND t.operating_day = ${today}
      ORDER BY t.joined_at ASC, t.sequence ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED`;
    if (rows.length === 0) throw conflict('QUEUE_EMPTY', 'No customers are waiting right now.');

    const tokenId = rows[0].id;
    const now = new Date();
    const updated = await tx.token.updateMany({
      where: { id: tokenId, status: 'WAITING' },
      data: { status: 'CALLED', counterId, calledAt: now, servedByUserId: actor.id },
    });
    if (updated.count !== 1) throw conflict('CONFLICT_RETRY', 'That customer was just called elsewhere. Please try again.');
    await tx.counter.update({ where: { id: counterId }, data: { currentTokenId: tokenId } });
    const token = await tx.token.findUniqueOrThrow({ where: { id: tokenId } });
    await logEvent(tx, {
      organisationId: counter.organisationId,
      queueId: token.queueId,
      tokenId,
      counterId,
      staffUserId: actor.id,
      eventType: 'TOKEN_CALLED',
      metadata: { tokenNumber: token.tokenNumber, counterName: counter.name, via: 'call-next' },
    });
    return { token, counterName: counter.name };
  });

  onTokenCalled(token, counterName, false);
  return token;
}

/** Calls a specific token (WAITING or SKIPPED) to a counter. */
export async function callSpecificToken(tokenId: string, counterId: string, actor: AuthUser): Promise<Token> {
  await assertCounterAccess(actor, counterId);

  const { token, counterName } = await runTx(async (tx) => {
    await lockCounter(tx, counterId);
    const counter = await tx.counter.findUnique({
      where: { id: counterId },
      include: { queues: true, organisation: true, currentToken: true },
    });
    if (!counter) throw notFound('Counter');
    assertCounterOperational(counter);
    await assertCounterFree(tx, counter);

    await lockToken(tx, tokenId);
    const current = await tx.token.findUnique({ where: { id: tokenId }, include: { queue: true } });
    if (!current || current.organisationId !== counter.organisationId) throw notFound('Token');
    if (!counter.queues.some((q) => q.queueId === current.queueId)) {
      throw conflict('WRONG_COUNTER', `${counter.name} does not serve the ${current.queue.name} queue.`);
    }
    if (current.queue.status === 'PAUSED') throw conflict('QUEUE_PAUSED', `${current.queue.name} is paused.`);
    assertTransition(current.tokenNumber, current.status, 'call');

    const token = await tx.token.update({
      where: { id: tokenId },
      data: { status: 'CALLED', counterId, calledAt: new Date(), servedByUserId: actor.id },
    });
    await tx.counter.update({ where: { id: counterId }, data: { currentTokenId: tokenId } });
    await logEvent(tx, {
      organisationId: counter.organisationId,
      queueId: token.queueId,
      tokenId,
      counterId,
      staffUserId: actor.id,
      eventType: 'TOKEN_CALLED',
      metadata: { tokenNumber: token.tokenNumber, counterName: counter.name, via: 'direct', from: current.status },
    });
    return { token, counterName: counter.name };
  });

  onTokenCalled(token, counterName, false);
  return token;
}

function assertCounterOperational(counter: { name: string; isActive: boolean; status: string }) {
  if (!counter.isActive) throw conflict('COUNTER_INACTIVE', `${counter.name} has been deactivated by an administrator.`);
  if (counter.status !== 'OPEN') throw conflict('COUNTER_CLOSED', `${counter.name} is closed. Open the counter first.`);
}

async function assertCounterFree(
  tx: Tx,
  counter: { id: string; name: string; currentTokenId: string | null; currentToken: Token | null },
) {
  const cur = counter.currentToken;
  if (cur && (cur.status === 'CALLED' || cur.status === 'SERVING')) {
    throw conflict(
      'COUNTER_BUSY',
      `${counter.name} is still handling token ${cur.tokenNumber}. Complete, skip or mark it as no-show first.`,
      { tokenId: cur.id },
    );
  }
  if (counter.currentTokenId) {
    // Stale pointer (token already finished) — clean it up.
    await tx.counter.update({ where: { id: counter.id }, data: { currentTokenId: null } });
  }
}

function onTokenCalled(token: Token, counterName: string, recall: boolean) {
  emitDisplayCall(token.organisationId, { tokenNumber: token.tokenNumber, counterName, recall });
  if (token.customerId) {
    notifySafe({
      userId: token.customerId,
      tokenId: token.id,
      type: recall ? 'TOKEN_RECALLED' : 'TOKEN_CALLED',
      title: recall ? `Reminder: token ${token.tokenNumber} is being called` : `It's your turn — ${token.tokenNumber}`,
      message: `Please proceed to ${counterName} now.`,
    });
  }
  emitTokenChanged(token.customerId, token.id, token.status);
  afterQueueChange(token.organisationId, token.queueId, recall ? 'token-recalled' : 'token-called');
}

// -----------------------------------------------------------------------------
// Token actions (recall / start / complete / skip / no-show / cancel)
// -----------------------------------------------------------------------------

const ACTION_EVENT: Record<Exclude<TokenAction, 'call' | 'release'>, QueueEventType> = {
  recall: 'TOKEN_RECALLED',
  start: 'TOKEN_SERVING',
  complete: 'TOKEN_COMPLETED',
  skip: 'TOKEN_SKIPPED',
  cancel: 'TOKEN_CANCELLED',
  noShow: 'TOKEN_NO_SHOW',
};

export async function performTokenAction(
  tokenId: string,
  action: Exclude<TokenAction, 'call' | 'release'>,
  actor: AuthUser,
  opts: { reason?: string } = {},
): Promise<Token> {
  // Read (unlocked) to learn the counter so we can lock counter → token.
  const peek = await prisma.token.findUnique({ where: { id: tokenId }, select: { counterId: true } });
  if (!peek) throw notFound('Token');

  const { token, counterName, previous } = await runTx(async (tx) => {
    if (peek.counterId) await lockCounter(tx, peek.counterId);
    await lockToken(tx, tokenId);
    const current = await tx.token.findUnique({
      where: { id: tokenId },
      include: { queue: { include: { organisation: true } }, counter: true },
    });
    if (!current) throw notFound('Token');
    if (current.counterId !== peek.counterId) {
      throw conflict('CONFLICT_RETRY', 'This token changed at the same moment. Please try again.');
    }

    await authoriseTokenAction(tx, current, action, actor);
    const to = assertTransition(current.tokenNumber, current.status, action);
    const now = new Date();

    const data: Prisma.TokenUpdateInput = { status: to };
    let releaseCounter = false;
    switch (action) {
      case 'recall':
        data.recallCount = { increment: 1 };
        break;
      case 'start':
        data.serviceStartedAt = now;
        data.servedBy = { connect: { id: actor.id } };
        break;
      case 'complete':
        data.completedAt = now;
        releaseCounter = true;
        break;
      case 'skip':
        data.skippedAt = now;
        releaseCounter = true;
        break;
      case 'noShow':
        data.completedAt = null;
        data.cancelledAt = now;
        releaseCounter = true;
        break;
      case 'cancel':
        data.cancelledAt = now;
        data.cancelReason = opts.reason ?? (current.customerId === actor.id ? 'Cancelled by customer' : 'Cancelled by staff');
        releaseCounter = true;
        break;
    }

    const token = await tx.token.update({ where: { id: tokenId }, data });
    if (releaseCounter && current.counterId) {
      await tx.counter.updateMany({
        where: { id: current.counterId, currentTokenId: tokenId },
        data: { currentTokenId: null },
      });
    }
    await logEvent(tx, {
      organisationId: current.organisationId,
      queueId: current.queueId,
      tokenId,
      counterId: current.counterId,
      staffUserId: current.customerId === actor.id ? null : actor.id,
      eventType: ACTION_EVENT[action],
      metadata: { tokenNumber: current.tokenNumber, from: current.status, to, ...(opts.reason ? { reason: opts.reason } : {}) },
    });
    return { token, counterName: current.counter?.name ?? 'the counter', previous: current };
  });

  // ---- side effects after commit ----
  if (action === 'recall') {
    onTokenCalled(token, counterName, true);
    return token;
  }
  if (token.customerId && previous.customerId !== actor.id) {
    const messages: Partial<Record<typeof action, { type: Parameters<typeof notifySafe>[0]['type']; title: string; message: string }>> = {
      start: { type: 'TOKEN_SERVING', title: `Now serving ${token.tokenNumber}`, message: `You are being served at ${counterName}.` },
      complete: { type: 'TOKEN_COMPLETED', title: `Visit completed`, message: `Token ${token.tokenNumber} has been served. Thank you for using QueueLess!` },
      skip: {
        type: 'TOKEN_SKIPPED',
        title: `Token ${token.tokenNumber} was skipped`,
        message: `You were not present when called. Please contact the staff desk — you may be called again.`,
      },
      noShow: { type: 'TOKEN_NO_SHOW', title: `Token ${token.tokenNumber} marked as no-show`, message: `Your token has been closed because you did not respond when called.` },
      cancel: { type: 'TOKEN_CANCELLED', title: `Token ${token.tokenNumber} cancelled`, message: token.cancelReason ?? 'Your token was cancelled by staff.' },
    };
    const m = messages[action];
    if (m) notifySafe({ userId: token.customerId, tokenId: token.id, ...m });
  } else if (token.customerId && action === 'cancel') {
    notifySafe({
      userId: token.customerId,
      tokenId: token.id,
      type: 'TOKEN_CANCELLED',
      title: `Token ${token.tokenNumber} cancelled`,
      message: 'You left the queue. You can join again at any time.',
    });
  }
  emitTokenChanged(token.customerId, token.id, token.status);
  afterQueueChange(token.organisationId, token.queueId, `token-${action}`);
  return token;
}

async function authoriseTokenAction(
  tx: Tx,
  token: Token & { queue: { organisation: { allowCustomerCancel: boolean; staffCanCancel: boolean } } },
  action: TokenAction,
  actor: AuthUser,
) {
  // Customers may cancel their own token (if the organisation allows it).
  if (action === 'cancel' && token.customerId === actor.id) {
    const membership = await getMembership(actor.id, token.organisationId, tx);
    const isMember = membership?.isActive;
    if (!isMember && !token.queue.organisation.allowCustomerCancel) {
      throw forbidden('This organisation does not allow customers to cancel tokens online. Please contact the desk.');
    }
    return;
  }

  // Everything else is staff territory.
  if (token.counterId && action !== 'cancel') {
    await assertCounterAccess(actor, token.counterId, tx);
  } else {
    const { membership } = await assertQueueOperator(actor, token.queueId, tx);
    if (action === 'cancel' && membership.role === 'STAFF' && !token.queue.organisation.staffCanCancel) {
      throw forbidden('Only administrators can cancel tokens in this organisation.');
    }
  }
}

// -----------------------------------------------------------------------------
// Counter open / close
// -----------------------------------------------------------------------------

export async function setCounterOpen(counterId: string, open: boolean, actor: AuthUser) {
  await assertCounterAccess(actor, counterId);
  let released: Token | null = null;
  const counter = await runTx(async (tx) => {
    await lockCounter(tx, counterId);
    const counter = await tx.counter.findUniqueOrThrow({ where: { id: counterId }, include: { currentToken: true } });
    if (open && !counter.isActive) throw conflict('COUNTER_INACTIVE', `${counter.name} has been deactivated by an administrator.`);
    if (!open && counter.currentToken) {
      const cur = counter.currentToken;
      if (cur.status === 'SERVING') {
        throw conflict('COUNTER_BUSY', `Finish serving token ${cur.tokenNumber} before closing ${counter.name}.`);
      }
      if (cur.status === 'CALLED') {
        // Counter going offline before service started: the customer goes back
        // to WAITING and keeps their original place (sequence is unchanged).
        await lockToken(tx, cur.id);
        assertTransition(cur.tokenNumber, cur.status, 'release');
        released = await tx.token.update({
          where: { id: cur.id },
          data: { status: 'WAITING', counterId: null, calledAt: null },
        });
      }
    }
    const updated = await tx.counter.update({
      where: { id: counterId },
      data: { status: open ? 'OPEN' : 'CLOSED', ...(open ? {} : { currentTokenId: null }) },
      include: { queues: true },
    });
    await logEvent(tx, {
      organisationId: counter.organisationId,
      counterId,
      staffUserId: actor.id,
      eventType: open ? 'COUNTER_OPENED' : 'COUNTER_CLOSED',
      metadata: { counterName: counter.name, ...(released ? { releasedToken: (released as Token).tokenNumber } : {}) },
    });
    return updated;
  });

  if (released) {
    const r = released as Token;
    if (r.customerId) {
      notifySafe({
        userId: r.customerId,
        tokenId: r.id,
        type: 'GENERAL',
        title: `Token ${r.tokenNumber} returned to the queue`,
        message: `${counter.name} closed before serving you. You keep your place and will be called again shortly.`,
      });
    }
    emitTokenChanged(r.customerId, r.id, r.status);
  }
  for (const q of counter.queues) afterQueueChange(counter.organisationId, q.queueId, open ? 'counter-opened' : 'counter-closed');
  emitOrgChanged(counter.organisationId, 'counter-updated');
  return counter;
}

// -----------------------------------------------------------------------------
// Queue status changes (open / pause / resume / close)
// -----------------------------------------------------------------------------

export type QueueStatusAction = 'open' | 'pause' | 'resume' | 'close';

export async function changeQueueStatus(
  queueId: string,
  action: QueueStatusAction,
  actor: AuthUser,
  opts: { cancelRemaining?: boolean } = {},
) {
  const cancelled: Token[] = [];
  const queue = await runTx(async (tx) => {
    await lockQueue(tx, queueId);
    const queue = await tx.queue.findUnique({ where: { id: queueId }, include: { organisation: true, service: true } });
    if (!queue || queue.isArchived) throw notFound('Queue');

    const allowed: Record<QueueStatusAction, string[]> = {
      open: ['CLOSED'],
      pause: ['OPEN'],
      resume: ['PAUSED'],
      close: ['OPEN', 'PAUSED'],
    };
    if (!allowed[action].includes(queue.status)) {
      throw conflict('INVALID_QUEUE_TRANSITION', `The queue is ${queue.status.toLowerCase()} and cannot be ${action === 'open' ? 'opened' : action === 'pause' ? 'paused' : action === 'resume' ? 'resumed' : 'closed'}.`);
    }
    if ((action === 'open' || action === 'resume') && !queue.service.isActive) {
      throw conflict('SERVICE_INACTIVE', `Activate the ${queue.service.name} service before opening this queue.`);
    }

    const today = operatingDayFor(queue.organisation.timezone);
    const data: Prisma.QueueUpdateInput = {
      status: action === 'pause' ? 'PAUSED' : action === 'close' ? 'CLOSED' : 'OPEN',
    };
    if (action === 'open' && queue.operatingDay !== today) {
      data.operatingDay = today;
      data.nextTokenNumber = 1;
    }

    if (action === 'close' && opts.cancelRemaining) {
      const remaining = await tx.token.findMany({
        where: { queueId, status: { in: ['WAITING', 'CALLED', 'SKIPPED'] } },
      });
      const now = new Date();
      for (const t of remaining) {
        const upd = await tx.token.update({
          where: { id: t.id },
          data: { status: 'CANCELLED', cancelledAt: now, cancelReason: 'Queue closed by the organisation' },
        });
        if (t.counterId) {
          await tx.counter.updateMany({ where: { id: t.counterId, currentTokenId: t.id }, data: { currentTokenId: null } });
        }
        cancelled.push(upd);
      }
    }

    const updated = await tx.queue.update({ where: { id: queueId }, data, include: { organisation: true } });
    const eventType: QueueEventType =
      action === 'open' ? 'QUEUE_OPENED' : action === 'pause' ? 'QUEUE_PAUSED' : action === 'resume' ? 'QUEUE_RESUMED' : 'QUEUE_CLOSED';
    await logEvent(tx, {
      organisationId: queue.organisationId,
      queueId,
      staffUserId: actor.id,
      eventType,
      metadata: { from: queue.status, to: updated.status, cancelledTokens: cancelled.length },
    });
    return updated;
  });

  // Notify waiting customers about the change.
  const notifyType = action === 'pause' ? 'QUEUE_PAUSED' : action === 'resume' ? 'QUEUE_RESUMED' : action === 'close' ? 'QUEUE_CLOSED' : null;
  if (notifyType) {
    const waiting = await prisma.token.findMany({
      where: { queueId, status: { in: ['WAITING', 'SKIPPED'] }, customerId: { not: null } },
      select: { id: true, customerId: true, tokenNumber: true },
    });
    const text = {
      QUEUE_PAUSED: { title: `${queue.name} is paused`, message: 'Service is temporarily paused. You keep your place in the queue.' },
      QUEUE_RESUMED: { title: `${queue.name} has resumed`, message: 'Service has resumed. Keep an eye on your position.' },
      QUEUE_CLOSED: { title: `${queue.name} closed to new customers`, message: 'Your token is still valid and will be served.' },
    }[notifyType];
    for (const t of waiting) notifySafe({ userId: t.customerId!, tokenId: t.id, type: notifyType, ...text });
  }
  for (const t of cancelled) {
    if (t.customerId) {
      notifySafe({
        userId: t.customerId,
        tokenId: t.id,
        type: 'TOKEN_CANCELLED',
        title: `Token ${t.tokenNumber} cancelled`,
        message: `${queue.name} at ${queue.organisation.name} has closed for the day. Sorry for the inconvenience.`,
      });
    }
    emitTokenChanged(t.customerId, t.id, t.status);
  }
  afterQueueChange(queue.organisationId, queueId, `queue-${action}`);
  return queue;
}

// -----------------------------------------------------------------------------
// After-change processing: live events + "turn approaching" notifications
// -----------------------------------------------------------------------------

export function afterQueueChange(organisationId: string, queueId: string, reason: string) {
  emitQueueChanged(organisationId, queueId, reason);
  processPositionNotifications(queueId).catch((err) => console.error('Position notification failed', err));
}

/**
 * Sends "turn approaching" (once, when people-ahead ≤ threshold) and
 * "you moved up" (when you advanced ≥ 5 places since the last update)
 * notifications. Bookkeeping columns on the token prevent duplicates.
 */
export async function processPositionNotifications(queueId: string) {
  const snapshot = await loadQueueSnapshot(queueId);
  const threshold = snapshot.queue.organisation.approachingThreshold;
  const tasks: Promise<unknown>[] = [];
  snapshot.waiting.forEach((t, ahead) => {
    if (!t.customerId) return;
    if (ahead <= threshold && !t.approachingNotified) {
      tasks.push(
        prisma.token
          .updateMany({ where: { id: t.id, approachingNotified: false }, data: { approachingNotified: true, lastNotifiedAhead: ahead } })
          .then((r) => {
            if (r.count === 1) {
              notifySafe({
                userId: t.customerId!,
                tokenId: t.id,
                type: 'TURN_APPROACHING',
                title: ahead === 0 ? `You're next — ${t.tokenNumber}` : `Your turn is approaching — ${t.tokenNumber}`,
                message:
                  ahead === 0
                    ? 'You are first in line. Please make your way to the service area.'
                    : `${ahead} ${ahead === 1 ? 'person' : 'people'} ahead of you. Please start heading over.`,
              });
            }
          }),
      );
    } else if (t.lastNotifiedAhead != null && t.lastNotifiedAhead - ahead >= 5) {
      tasks.push(
        prisma.token.update({ where: { id: t.id }, data: { lastNotifiedAhead: ahead } }).then(() =>
          notifySafe({
            userId: t.customerId!,
            tokenId: t.id,
            type: 'POSITION_UPDATE',
            title: `You moved up — ${t.tokenNumber}`,
            message: `Now ${ahead} ahead of you in ${snapshot.queue.name}.`,
          }),
        ),
      );
    }
  });
  await Promise.all(tasks);
}

// -----------------------------------------------------------------------------
// End-of-day housekeeping
// -----------------------------------------------------------------------------

/**
 * Tokens left WAITING/CALLED/SKIPPED from a previous operating day are expired
 * (CANCELLED with a reason) so they never pollute today's queue. History is
 * preserved; nothing is deleted.
 */
export async function expireStaleTokens(): Promise<number> {
  const orgs = await prisma.organisation.findMany({ select: { id: true, timezone: true } });
  let total = 0;
  for (const org of orgs) {
    const today = operatingDayFor(org.timezone);
    const stale = await prisma.token.findMany({
      where: { organisationId: org.id, operatingDay: { lt: today }, status: { in: ['WAITING', 'CALLED', 'SKIPPED'] } },
      select: { id: true, queueId: true },
    });
    if (stale.length === 0) continue;
    const ids = stale.map((s) => s.id);
    await prisma.$transaction([
      prisma.counter.updateMany({ where: { currentTokenId: { in: ids } }, data: { currentTokenId: null } }),
      prisma.token.updateMany({
        where: { id: { in: ids }, status: { in: ['WAITING', 'CALLED', 'SKIPPED'] } },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'Expired at the end of the operating day' },
      }),
    ]);
    total += ids.length;
    for (const qid of new Set(stale.map((s) => s.queueId))) emitQueueChanged(org.id, qid, 'tokens-expired');
  }
  return total;
}
