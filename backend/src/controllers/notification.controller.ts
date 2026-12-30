import type { Request, Response } from 'express';
import { ok } from '../utils/response';
import * as notifications from '../services/notification.service';

export async function list(req: Request, res: Response) {
  return ok(res, await notifications.listNotifications(req.user!.id, req.query as never));
}

export async function markRead(req: Request, res: Response) {
  await notifications.markRead(req.user!.id, req.params.id);
  return ok(res, { read: true });
}

export async function markAllRead(req: Request, res: Response) {
  await notifications.markAllRead(req.user!.id);
  return ok(res, { readAll: true });
}
