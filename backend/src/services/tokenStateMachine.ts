import type { TokenStatus } from '@prisma/client';
import { conflict } from '../utils/errors';

/**
 * Token state machine — the single source of truth for which status changes
 * are legal. Every mutation in the queue engine calls `assertTransition`
 * before writing, so an invalid change (e.g. serving a COMPLETED token or
 * re-queueing a CANCELLED one) is impossible regardless of the caller.
 *
 *   WAITING ──call──▶ CALLED ──start──▶ SERVING ──complete──▶ COMPLETED
 *      │                │  ▲ (recall)
 *      │                ├──skip──▶ SKIPPED ──call──▶ CALLED   (policy: skipped tokens may be re-called)
 *      │                ├──no-show──▶ NO_SHOW
 *      │                └──release──▶ WAITING  (counter closed before service started)
 *      ├──skip──▶ SKIPPED
 *      └──cancel──▶ CANCELLED   (also from CALLED / SKIPPED)
 *
 * Terminal states: COMPLETED, CANCELLED, NO_SHOW.
 */

export type TokenAction = 'call' | 'recall' | 'start' | 'complete' | 'skip' | 'cancel' | 'noShow' | 'release';

export const TRANSITIONS: Record<TokenAction, { from: TokenStatus[]; to: TokenStatus }> = {
  call: { from: ['WAITING', 'SKIPPED'], to: 'CALLED' },
  recall: { from: ['CALLED'], to: 'CALLED' },
  start: { from: ['CALLED'], to: 'SERVING' },
  complete: { from: ['SERVING'], to: 'COMPLETED' },
  skip: { from: ['WAITING', 'CALLED'], to: 'SKIPPED' },
  cancel: { from: ['WAITING', 'CALLED', 'SKIPPED'], to: 'CANCELLED' },
  noShow: { from: ['CALLED', 'SKIPPED'], to: 'NO_SHOW' },
  release: { from: ['CALLED'], to: 'WAITING' },
};

export const TERMINAL_STATUSES: TokenStatus[] = ['COMPLETED', 'CANCELLED', 'NO_SHOW'];

export function canTransition(from: TokenStatus, action: TokenAction): boolean {
  return TRANSITIONS[action].from.includes(from);
}

const ACTION_LABEL: Record<TokenAction, string> = {
  call: 'called',
  recall: 'recalled',
  start: 'moved to serving',
  complete: 'completed',
  skip: 'skipped',
  cancel: 'cancelled',
  noShow: 'marked as no-show',
  release: 'released',
};

export function assertTransition(tokenNumber: string, from: TokenStatus, action: TokenAction): TokenStatus {
  if (!canTransition(from, action)) {
    throw conflict(
      'INVALID_TRANSITION',
      `Token ${tokenNumber} is ${from.toLowerCase().replace('_', '-')} and cannot be ${ACTION_LABEL[action]}.`,
      { from, action, allowedFrom: TRANSITIONS[action].from },
    );
  }
  return TRANSITIONS[action].to;
}
