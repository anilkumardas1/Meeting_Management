/**
 * The UI works in UTC throughout, matching the API, so no value here is ever
 * passed through the browser's local time zone.
 */
export const BUSINESS_START_HOUR = 8;
export const BUSINESS_END_HOUR = 20;
export const SLOT_MINUTES = 15;

const BUSINESS_START_MINUTE = BUSINESS_START_HOUR * 60;
const BUSINESS_END_MINUTE = BUSINESS_END_HOUR * 60;

/** Today in UTC as YYYY-MM-DD, for the date picker's initial value. */
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** "08:00", "08:15", ... "20:00" — every legal start or end on the grid. */
export function slotTimes(): string[] {
  const times: string[] = [];
  for (let minute = BUSINESS_START_MINUTE; minute <= BUSINESS_END_MINUTE; minute += SLOT_MINUTES) {
    times.push(formatMinutes(minute));
  }
  return times;
}

export function hourLabels(): string[] {
  const labels: string[] = [];
  for (let hour = BUSINESS_START_HOUR; hour <= BUSINESS_END_HOUR; hour += 1) {
    labels.push(String(hour).padStart(2, '0') + ':00');
  }
  return labels;
}

export function formatMinutes(minuteOfDay: number): string {
  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;
  return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
}

export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

/** Combines the picker's date with an HH:mm slot into the ISO instant the API expects. */
export function toIsoUtc(date: string, time: string): string {
  return date + 'T' + time + ':00Z';
}

/** "10:00" from an ISO instant, without touching the local zone. */
export function timeOfIso(iso: string): string {
  return iso.slice(11, 16);
}

export function dateOfIso(iso: string): string {
  return iso.slice(0, 10);
}

/** How far through the business day an instant sits, as a percentage, for the timeline. */
export function percentOfBusinessDay(iso: string): number {
  const minute = minutesOf(timeOfIso(iso));
  const span = BUSINESS_END_MINUTE - BUSINESS_START_MINUTE;
  const clamped = Math.min(Math.max(minute, BUSINESS_START_MINUTE), BUSINESS_END_MINUTE);
  return ((clamped - BUSINESS_START_MINUTE) / span) * 100;
}

export function formatDuration(startIso: string, endIso: string): string {
  const minutes = minutesOf(timeOfIso(endIso)) - minutesOf(timeOfIso(startIso));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return rest + ' min';
  if (rest === 0) return hours + ' hr';
  return hours + ' hr ' + rest + ' min';
}

/** "Tuesday, 14 May 2030", written from UTC parts so the label matches the data. */
export function formatDayLabel(date: string): string {
  const parsed = new Date(date + 'T00:00:00Z');
  return parsed.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Default end slot: one hour after the chosen start, clamped to the end of the day. */
export function defaultEndFor(start: string): string {
  const end = Math.min(minutesOf(start) + 60, BUSINESS_END_MINUTE);
  return formatMinutes(end);
}
