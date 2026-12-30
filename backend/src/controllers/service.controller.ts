import type { Request, Response } from 'express';
import { ok, created } from '../utils/response';
import * as catalog from '../services/catalog.service';

export async function create(req: Request, res: Response) {
  return created(res, await catalog.createService(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  return ok(res, await catalog.updateService(req.user!, req.params.id, req.body));
}

export async function remove(req: Request, res: Response) {
  return ok(res, await catalog.removeService(req.user!, req.params.id));
}
