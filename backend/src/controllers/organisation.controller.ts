import type { Request, Response } from 'express';
import { ok, created } from '../utils/response';
import * as orgs from '../services/organisation.service';
import * as catalog from '../services/catalog.service';
import * as display from '../services/display.service';
import { assertOrgAdmin } from '../services/access.service';
import { listOrganisationTokens } from '../services/tokenQuery.service';

export async function list(req: Request, res: Response) {
  return ok(res, await orgs.listPublicOrganisations(req.query as never));
}

export async function getOne(req: Request, res: Response) {
  return ok(res, await orgs.getPublicOrganisation(req.params.id));
}

export async function create(req: Request, res: Response) {
  return created(res, await orgs.createOrganisation(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  return ok(res, await orgs.updateOrganisation(req.user!, req.params.id, req.body));
}

export async function remove(req: Request, res: Response) {
  await orgs.deactivateOrganisation(req.user!, req.params.id);
  return ok(res, { deactivated: true });
}

export async function listServices(req: Request, res: Response) {
  const org = await orgs.findOrganisation(req.params.id);
  return ok(res, await catalog.listServices(org.id, req.user));
}

export async function listTokens(req: Request, res: Response) {
  await assertOrgAdmin(req.user!, req.params.id);
  return ok(res, await listOrganisationTokens(req.params.id, req.query as never));
}

export async function getDisplay(req: Request, res: Response) {
  return ok(res, await display.getPublicDisplay(req.params.slug));
}
