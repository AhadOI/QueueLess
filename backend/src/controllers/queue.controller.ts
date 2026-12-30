import type { Request, Response } from 'express';
import { ok, created } from '../utils/response';
import { badRequest } from '../utils/errors';
import * as queueAdmin from '../services/queueAdmin.service';
import * as queueState from '../services/queueState.service';
import * as engine from '../services/queueEngine.service';
import { assertQueueOperator } from '../services/access.service';
import { getTokenDetail } from '../services/tokenQuery.service';

export async function list(req: Request, res: Response) {
  const organisationId = req.query.organisationId as string | undefined;
  if (!organisationId) {
    // Public directory of open/paused queues (no private data).
    return ok(res, await queueState.summariseQueues({ isArchived: false, organisation: { isActive: true }, service: { isActive: true } }));
  }
  if (req.user) {
    try {
      return ok(res, await queueAdmin.listQueuesForOrganisation(req.user, organisationId));
    } catch {
      // Non-members fall back to the public queue summaries.
    }
  }
  return ok(res, await queueState.summariseQueues({ organisationId, isArchived: false, service: { isActive: true } }));
}

export async function getOne(req: Request, res: Response) {
  return ok(res, await queueState.getPublicQueueSummary(req.params.id));
}

export async function create(req: Request, res: Response) {
  return created(res, await queueAdmin.createQueue(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  return ok(res, await queueAdmin.updateQueue(req.user!, req.params.id, req.body));
}

export async function remove(req: Request, res: Response) {
  await queueAdmin.archiveQueue(req.user!, req.params.id);
  return ok(res, { archived: true });
}

async function setStatus(req: Request, res: Response, action: engine.QueueStatusAction) {
  const q = await queueState.loadQueueSnapshot(req.params.id);
  const { assertOrgAdmin } = await import('../services/access.service');
  await assertOrgAdmin(req.user!, q.queue.organisationId);
  const updated = await engine.changeQueueStatus(req.params.id, action, req.user!, {
    cancelRemaining: Boolean(req.body?.cancelRemaining),
  });
  return ok(res, updated);
}

export const open = (req: Request, res: Response) => setStatus(req, res, 'open');
export const pause = (req: Request, res: Response) => setStatus(req, res, 'pause');
export const resume = (req: Request, res: Response) => setStatus(req, res, 'resume');
export const close = (req: Request, res: Response) => setStatus(req, res, 'close');

/** Customer joins a queue. */
export async function join(req: Request, res: Response) {
  const token = await engine.joinQueue({
    queueId: req.params.id,
    joiningType: req.body.joiningType ?? 'REMOTE',
    customerId: req.user!.id,
  });
  return created(res, await getTokenDetail(token.id, req.user!));
}

/** Staff registers a walk-in customer (no customer account required). */
export async function addWalkIn(req: Request, res: Response) {
  await assertQueueOperator(req.user!, req.params.id);
  const token = await engine.joinQueue({
    queueId: req.params.id,
    joiningType: 'WALK_IN',
    guestName: req.body.guestName,
    guestPhone: req.body.guestPhone ?? null,
    staffUserId: req.user!.id,
  });
  return created(res, await getTokenDetail(token.id, req.user!));
}

export async function listTokens(req: Request, res: Response) {
  if (!req.params.id) throw badRequest('Queue ID required');
  return ok(res, await queueAdmin.listQueueTokens(req.user!, req.params.id, req.query as never));
}
