import type { Response } from 'express';

/**
 * Consistent response envelope:
 *   success → { success: true, data }
 *   failure → { success: false, error: { code, message, details? } }  (see errorHandler)
 */
export function ok<T>(res: Response, data: T, status = 200) {
  return res.status(status).json({ success: true, data });
}

export function created<T>(res: Response, data: T) {
  return ok(res, data, 201);
}
