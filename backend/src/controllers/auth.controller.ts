import type { Request, Response } from 'express';
import { env } from '../config/env';
import { SESSION_COOKIE } from '../config/constants';
import { ok, created } from '../utils/response';
import * as auth from '../services/auth.service';

function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export async function register(req: Request, res: Response) {
  const { user, token } = await auth.registerCustomer(req.body);
  setSessionCookie(res, token);
  return created(res, { user, token });
}

export async function registerOrganisation(req: Request, res: Response) {
  const { user, organisation, token } = await auth.registerOrganisation(req.body);
  setSessionCookie(res, token);
  return created(res, { user, organisation, token });
}

export async function login(req: Request, res: Response) {
  const { user, token } = await auth.login(req.body.email, req.body.password);
  setSessionCookie(res, token);
  return ok(res, { user, token });
}

export async function logout(req: Request, res: Response) {
  if (req.user && req.body?.everywhere) await auth.logoutEverywhere(req.user.id);
  res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: env.COOKIE_SAMESITE, secure: env.COOKIE_SECURE });
  return ok(res, { loggedOut: true });
}

export async function me(req: Request, res: Response) {
  return ok(res, await auth.getProfile(req.user!.id));
}

export async function session(req: Request, res: Response) {
  if (!req.user) return ok(res, { user: null });
  return ok(res, { user: await auth.getProfile(req.user.id) });
}

export async function updateProfile(req: Request, res: Response) {
  return ok(res, await auth.updateProfile(req.user!.id, req.body));
}

export async function changePassword(req: Request, res: Response) {
  const token = await auth.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword);
  setSessionCookie(res, token);
  return ok(res, { changed: true, token });
}
