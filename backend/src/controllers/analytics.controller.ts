import type { Request, Response } from 'express';
import { ok } from '../utils/response';
import * as analytics from '../services/analytics.service';

export async function overview(req: Request, res: Response) {
  const { organisationId, days } = req.query as unknown as { organisationId: string; days: number };
  return ok(res, await analytics.getOverview(req.user!, organisationId, days));
}

export async function queues(req: Request, res: Response) {
  const { organisationId, days } = req.query as unknown as { organisationId: string; days: number };
  return ok(res, await analytics.getQueueAnalytics(req.user!, organisationId, days));
}

export async function counters(req: Request, res: Response) {
  const { organisationId, days } = req.query as unknown as { organisationId: string; days: number };
  return ok(res, await analytics.getCounterAnalytics(req.user!, organisationId, days));
}
