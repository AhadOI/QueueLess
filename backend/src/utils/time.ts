/**
 * Time helpers. Token sequences reset per *operating day*, computed in the
 * organisation's own timezone so that a clinic in Mumbai resets at local
 * midnight, not UTC midnight.
 */

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type DayKey = (typeof DAY_KEYS)[number];

export interface DayHours {
  open: string; // "09:00"
  close: string; // "17:00"
  closed?: boolean;
}
export type OperatingHours = Partial<Record<DayKey, DayHours>>;

function partsInZone(date: Date, timeZone: string) {
  let tz = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    tz = 'UTC';
  }
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return parts as Record<string, string>;
}

/** YYYY-MM-DD for `date` in `timeZone`. */
export function operatingDayFor(timeZone: string, date = new Date()): string {
  const p = partsInZone(date, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Whether `date` falls inside the configured hours (true when no hours configured). */
export function isWithinOperatingHours(
  hours: OperatingHours | null | undefined,
  timeZone: string,
  date = new Date(),
): boolean {
  if (!hours || Object.keys(hours).length === 0) return true;
  const p = partsInZone(date, timeZone);
  const key = p.weekday.toLowerCase().slice(0, 3) as DayKey;
  const today = hours[key];
  if (!today || today.closed) return false;
  const now = `${p.hour}:${p.minute}`;
  return now >= today.open && now < today.close;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const minutesBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 60000;
