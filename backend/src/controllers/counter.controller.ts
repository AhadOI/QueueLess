import type { Request, Response } from 'express';
import { ok, created } from '../utils/response';
import * as counters from '../services/counter.service';
import * as engine from '../services/queueEngine.service';
import { getTokenDetail } from '../services/tokenQuery.service';

export async function list(req: Request, res: Response) {
  return ok(res, await counters.listCounters(req.user!, req.query.organisationId as string));
}

export async function mine(req: Request, res: Response) {
  return ok(res, await counters.myCounters(req.user!));
}

export async function getOne(req: Request, res: Response) {
  return ok(res, await counters.getCounter(req.user!, req.params.id));
}

export async function create(req: Request, res: Response) {
  return created(res, await counters.createCounter(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  return ok(res, await counters.updateCounter(req.user!, req.params.id, req.body));
}

export async function open(req: Request, res: Response) {
  await engine.setCounterOpen(req.params.id, true, req.user!);
  return ok(res, await counters.getCounter(req.user!, req.params.id));
}

export async function close(req: Request, res: Response) {
  await engine.setCounterOpen(req.params.id, false, req.user!);
  return ok(res, await counters.getCounter(req.user!, req.params.id));
}

export async function callNext(req: Request, res: Response) {
  const token = await engine.callNext(req.params.id, req.user!);
  return ok(res, await getTokenDetail(token.id, req.user!));
}
