import type { Request, Response } from 'express';
import { ok, created } from '../utils/response';
import * as staff from '../services/staff.service';

export async function list(req: Request, res: Response) {
  return ok(res, await staff.listStaff(req.user!, req.query.organisationId as string));
}

export async function create(req: Request, res: Response) {
  return created(res, await staff.createStaff(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  return ok(res, await staff.updateStaff(req.user!, req.params.id, req.body));
}

export async function deactivate(req: Request, res: Response) {
  return ok(res, await staff.updateStaff(req.user!, req.params.id, { isActive: false }));
}

export async function activity(req: Request, res: Response) {
  return ok(res, await staff.staffActivity(req.user!, req.params.id));
}
