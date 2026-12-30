export const SESSION_COOKIE = 'ql_session';

/** Token statuses that still occupy a place in (or at the front of) a queue. */
export const ACTIVE_TOKEN_STATUSES = ['WAITING', 'CALLED', 'SERVING'] as const;
/** Statuses that block the same customer from joining the same queue again. */
export const BLOCKING_TOKEN_STATUSES = ['WAITING', 'CALLED', 'SERVING', 'SKIPPED'] as const;
/** Tokens currently occupying a counter. */
export const IN_SERVICE_STATUSES = ['CALLED', 'SERVING'] as const;
