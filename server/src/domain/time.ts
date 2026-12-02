/**
 * Everything in this system is UTC: the API, the database and the UI.
 * These helpers exist so no other module has to think about parsing or offsets.
 */

/** Accepts the subset of ISO 8601 we promise to handle: a UTC instant with an explicit Z. */
const ISO_UTC = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?Z$/;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_ONLY = /^(\d{2}):(\d{2})$/;

export const MINUTES_PER_SLOT = 15;
export const BUSINESS_START_MINUTE = 8 * 60; // 08:00 UTC
export const BUSINESS_END_MINUTE = 20 * 60; // 20:00 UTC

/**
 * Parses an ISO 8601 UTC timestamp. Returns null for anything malformed,
 * including values that look right but are not real dates ("2030-02-31T10:00:00Z").
 * We deliberately do not accept offsets other than Z; silently converting
 * "+05:30" would make the UTC-only contract a lie.
 */
export function parseUtcTimestamp(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const match = ISO_UTC.exec(value);
  if (!match) return null;

  const [, year, month, day, hour, minute, second = '0', millis = '0'] = match;
  const ms = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(millis.padEnd(3, '0')),
  );
  const date = new Date(ms);

  // Date.UTC rolls overflowing components over (month 13 becomes January).
  // Comparing back catches that and leap-year mistakes in one check.
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) {
    return null;
  }
  return date;
}

/** Parses a YYYY-MM-DD query parameter into midnight UTC on that day. */
export function parseUtcDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return null;
  return parseUtcTimestamp(`${value}T00:00:00Z`);
}

/** Parses an HH:mm query parameter into minutes since midnight. */
export function parseMinutesOfDay(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = TIME_ONLY.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Combines a UTC day with minutes since midnight. Used by the availability search. */
export function atMinuteOfDay(day: Date, minuteOfDay: number): Date {
  return new Date(day.getTime() + minuteOfDay * 60_000);
}

export function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function minuteOfUtcDay(date: Date): number {
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

export function minutesBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / 60_000;
}

/** R2: minutes must be 00/15/30/45 with no stray seconds or milliseconds. */
export function isOnSlotBoundary(date: Date): boolean {
  return (
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0 &&
    date.getUTCMinutes() % MINUTES_PER_SLOT === 0
  );
}

/** "10:00" — used in error messages, which quote times in UTC. */
export function formatUtcTime(date: Date): string {
  return date.toISOString().slice(11, 16);
}
