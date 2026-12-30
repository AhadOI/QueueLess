import type { Request, Response } from 'express';
import { ok } from '../utils/response';
import * as queries from '../services/tokenQuery.service';
import * as engine from '../services/queueEngine.service';

export async function mine(req: Request, res: Response) {
  return ok(res, await queries.getCustomerTokens(req.user!.id));
}

export async function getOne(req: Request, res: Response) {
  return ok(res, await queries.getTokenDetail(req.params.id, req.user!));
}

export async function position(req: Request, res: Response) {
  return ok(res, await queries.getTokenPosition(req.params.id, req.user!));
}

export async function call(req: Request, res: Response) {
  const token = await engine.callSpecificToken(req.params.id, req.body.counterId, req.user!);
  return ok(res, await queries.getTokenDetail(token.id, req.user!));
}

const makeAction = (action: 'recall' | 'start' | 'complete' | 'skip' | 'cancel' | 'noShow') =>
  async (req: Request, res: Response) => {
    const token = await engine.performTokenAction(req.params.id, action, req.user!, { reason: req.body?.reason });
    return ok(res, await queries.getTokenDetail(token.id, req.user!));
  };

export const recall = makeAction('recall');
export const start = makeAction('start');
export const complete = makeAction('complete');
export const skip = makeAction('skip');
export const cancel = makeAction('cancel');
export const noShow = makeAction('noShow');
