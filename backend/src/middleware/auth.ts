import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { SESSION_COOKIE } from '../config/constants';
import { forbidden, unauthorized } from '../utils/errors';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  createdAt: Date;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface JwtPayload {
  sub: string;
  ver: number;
}

export function signSession(userId: string, tokenVersion: number): string {
  return jwt.sign({ sub: userId, ver: tokenVersion } satisfies JwtPayload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

/** Extracts the session JWT from the httpOnly cookie or an `Authorization: Bearer` header. */
export function extractToken(req: Pick<Request, 'cookies' | 'headers'>): string | null {
  const cookie = req.cookies?.[SESSION_COOKIE];
  if (cookie) return cookie;
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return null;
}

/**
 * Verifies a JWT and loads the user. The DB lookup on every request lets us
 * immediately reject deactivated accounts and sessions revoked by bumping
 * `tokenVersion` (logout-everywhere / password change / deactivation).
 */
export async function resolveUserFromToken(token: string | null): Promise<AuthUser | null> {
  if (!token) return null;
  let payload: JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as unknown as JwtPayload;
  } catch {
    return null;
  }
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
      tokenVersion: true,
      createdAt: true,
    },
  });
  if (!user || !user.isActive || user.tokenVersion !== payload.ver) return null;
  const { isActive: _a, tokenVersion: _v, ...safe } = user;
  return safe;
}

/** Requires a valid session. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = await resolveUserFromToken(extractToken(req));
    if (!user) return next(unauthorized('Your session has expired. Please sign in again.'));
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Attaches the user if a valid session exists, but never rejects. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = await resolveUserFromToken(extractToken(req));
    if (user) req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Coarse global-role gate. Fine-grained organisation checks live in access.service. */
export const requireRole =
  (...roles: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
