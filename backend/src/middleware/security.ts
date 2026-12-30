import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';
import { forbidden } from '../utils/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence for cookie-based sessions.
 *
 * Sessions live in an httpOnly, SameSite cookie, which already stops most
 * cross-site requests. As a second layer, every state-changing request that
 * carries an Origin (or Referer) header must come from an allow-listed origin.
 * Requests without either header (curl, Postman, server-to-server, tests) are
 * not browser-initiated cross-site requests and are allowed.
 */
export function originGuard(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.headers.origin ?? (req.headers.referer ? safeOrigin(req.headers.referer) : undefined);
  if (!origin) return next();
  const originHost = safeHost(origin);
  const reqHost = req.get('x-forwarded-host') ?? req.get('host');
  if ((originHost && reqHost && originHost === reqHost) || env.corsOrigins.includes(origin)) return next();
  return next(forbidden('Request origin is not allowed.'));
}

function safeOrigin(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

function safeHost(url: string): string | undefined {
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

const limiterMessage = (message: string) => ({
  success: false,
  error: { code: 'RATE_LIMITED', message },
});

/** General API limiter (generous; protects against floods). */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 10_000 : 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limiterMessage('Too many requests. Please slow down.'),
});

/** Strict limiter for credential endpoints (brute-force protection). */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 10_000 : 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limiterMessage('Too many sign-in attempts. Please wait a few minutes and try again.'),
});

/** Limits how often a single client can create tokens. */
export const joinLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 10_000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limiterMessage('Too many queue requests. Please wait a moment.'),
});
