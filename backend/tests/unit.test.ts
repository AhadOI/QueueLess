import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition } from '../src/services/tokenStateMachine';
import { effectiveAverage, estimateWaitMinutes } from '../src/services/eta';

describe('Token state machine', () => {
  it('allows the standard lifecycle WAITING → CALLED → SERVING → COMPLETED', () => {
    expect(assertTransition('A001', 'WAITING', 'call')).toBe('CALLED');
    expect(assertTransition('A001', 'CALLED', 'recall')).toBe('CALLED');
    expect(assertTransition('A001', 'CALLED', 'start')).toBe('SERVING');
    expect(assertTransition('A001', 'SERVING', 'complete')).toBe('COMPLETED');
  });

  it('allows skipping and re-calling a skipped token', () => {
    expect(assertTransition('A002', 'WAITING', 'skip')).toBe('SKIPPED');
    expect(assertTransition('A002', 'CALLED', 'skip')).toBe('SKIPPED');
    expect(assertTransition('A002', 'SKIPPED', 'call')).toBe('CALLED');
  });

  it('blocks terminal tokens from re-entering the queue or being served again', () => {
    for (const terminal of ['COMPLETED', 'CANCELLED', 'NO_SHOW'] as const) {
      expect(canTransition(terminal, 'call')).toBe(false);
      expect(canTransition(terminal, 'start')).toBe(false);
      expect(canTransition(terminal, 'complete')).toBe(false);
      expect(canTransition(terminal, 'cancel')).toBe(false);
      expect(() => assertTransition('A003', terminal, 'call')).toThrow(/cannot be called/i);
    }
  });

  it('blocks starting a WAITING token directly without calling it first', () => {
    expect(() => assertTransition('A004', 'WAITING', 'start')).toThrow();
    expect(() => assertTransition('A004', 'WAITING', 'complete')).toThrow();
  });
});

describe('Waiting-time estimator', () => {
  it('matches ahead × averageServiceMinutes with one idle counter', () => {
    expect(estimateWaitMinutes({ ahead: 5, averageServiceMinutes: 4, activeCounters: 1 })).toBe(20);
    expect(estimateWaitMinutes({ ahead: 0, averageServiceMinutes: 6, activeCounters: 1 })).toBe(0);
  });

  it('accounts for multiple parallel counters', () => {
    // 4 people ahead, 2 idle counters, 10 min each → both counters take 2 customers → 20 min
    expect(estimateWaitMinutes({ ahead: 4, averageServiceMinutes: 10, activeCounters: 2 })).toBe(20);
    // 1 person ahead, 2 idle counters → second counter is free immediately → 0 min
    expect(estimateWaitMinutes({ ahead: 1, averageServiceMinutes: 10, activeCounters: 2 })).toBe(0);
  });

  it('accounts for partially elapsed service at a busy counter', () => {
    const now = new Date('2026-12-30T10:10:00Z');
    const started = new Date('2026-12-30T10:04:00Z'); // 6 min elapsed out of 10 min avg → 4 min left
    expect(
      estimateWaitMinutes({
        ahead: 0,
        averageServiceMinutes: 10,
        activeCounters: 1,
        inService: [{ status: 'SERVING', serviceStartedAt: started }],
        now,
      }),
    ).toBe(4);
  });

  it('blends observed durations only once 5+ samples exist', () => {
    expect(effectiveAverage(10, [4, 4, 4, 4])).toBe(10);
    expect(effectiveAverage(10, [6, 6, 6, 6, 6])).toBe(8);
  });
});
