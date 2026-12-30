/**
 * Waiting-time estimation (pure, unit-tested).
 *
 * Baseline formula from the spec:
 *     wait = peopleAhead × averageServiceTime
 *
 * Improvement: we model the counters as parallel servers. Each open counter
 * becomes free either now (idle) or when its current customer is expected to
 * finish (avg − elapsed). Every person ahead of you takes the earliest free
 * counter for `avg` minutes; your wait is when the next counter frees up
 * after all of them. With one counter and nobody in service this reduces
 * exactly to `ahead × avg`.
 *
 * This is an ESTIMATE — the UI always labels it as such.
 */

export interface InServiceToken {
  status: 'CALLED' | 'SERVING';
  calledAt?: Date | null;
  serviceStartedAt?: Date | null;
}

export interface EtaInput {
  ahead: number;
  averageServiceMinutes: number;
  activeCounters: number;
  inService?: InServiceToken[];
  now?: Date;
}

export function estimateWaitMinutes({
  ahead,
  averageServiceMinutes,
  activeCounters,
  inService = [],
  now = new Date(),
}: EtaInput): number {
  const avg = Math.max(averageServiceMinutes, 0.1);
  const counters = Math.max(1, Math.floor(activeCounters));

  // Remaining minutes for customers currently occupying counters.
  const busy = inService
    .map((t) => {
      if (t.status === 'SERVING' && t.serviceStartedAt) {
        const elapsed = (now.getTime() - t.serviceStartedAt.getTime()) / 60000;
        return Math.max(avg - elapsed, avg * 0.1);
      }
      return avg; // CALLED: service not started yet
    })
    .sort((a, b) => a - b)
    .slice(0, counters);

  const freeAt: number[] = [...busy, ...Array(counters - busy.length).fill(0)];

  for (let i = 0; i < ahead; i++) {
    freeAt.sort((a, b) => a - b);
    freeAt[0] += avg;
  }
  return Math.round(Math.min(...freeAt));
}

/** Blends configured and observed average service time once we have enough samples. */
export function effectiveAverage(configured: number, observedSamples: number[]): number {
  if (observedSamples.length < 5) return configured;
  const observed = observedSamples.reduce((s, v) => s + v, 0) / observedSamples.length;
  return Math.round(((configured + observed) / 2) * 10) / 10;
}
