import { ApiError } from '../http/errors.js';
import { parseUtcTimestamp } from '../domain/time.js';

export const TITLE_MAX_LENGTH = 100;

/**
 * Pragmatic email check: one @, something either side, a dot in the domain and
 * no whitespace. Full RFC 5322 validation is famously not worth it, and there
 * is no sign-up flow here that would make a stricter check meaningful.
 */
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export interface CreateBookingInput {
  roomId: number;
  title: string;
  organizerEmail: string;
  attendees: number;
  start: Date;
  end: Date;
}

type FieldErrors = Record<string, string>;

/**
 * Shape validation only: types, lengths, formats. The business rules live in
 * domain/rules.ts and run after this, on values that are already well-typed.
 *
 * All field problems are collected rather than thrown one at a time, so the
 * form can highlight everything that is wrong in a single round trip.
 */
export function parseCreateBookingInput(body: unknown): CreateBookingInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw ApiError.validation('Request body must be a JSON object.');
  }

  const raw = body as Record<string, unknown>;
  const fields: FieldErrors = {};

  const roomId = asInteger(raw.roomId);
  if (roomId === null || roomId <= 0) {
    fields.roomId = 'roomId must be a positive integer.';
  }

  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (title.length < 1 || title.length > TITLE_MAX_LENGTH) {
    fields.title = `title must be 1 to ${TITLE_MAX_LENGTH} characters after trimming.`;
  }

  const organizerEmail = typeof raw.organizerEmail === 'string' ? raw.organizerEmail.trim() : '';
  if (!EMAIL.test(organizerEmail)) {
    fields.organizerEmail = 'organizerEmail must be a valid email address.';
  }

  const attendees = asInteger(raw.attendees);
  if (attendees === null || attendees < 1) {
    fields.attendees = 'attendees must be an integer of at least 1.';
  }

  const start = parseUtcTimestamp(raw.start);
  if (!start) {
    fields.start = 'start must be an ISO 8601 UTC timestamp, for example 2030-05-14T10:00:00Z.';
  }

  const end = parseUtcTimestamp(raw.end);
  if (!end) {
    fields.end = 'end must be an ISO 8601 UTC timestamp, for example 2030-05-14T11:00:00Z.';
  }

  if (Object.keys(fields).length > 0) {
    throw ApiError.validation('The booking could not be created because some fields are invalid.', {
      fields,
    });
  }

  return {
    roomId: roomId as number,
    title,
    organizerEmail,
    attendees: attendees as number,
    start: start as Date,
    end: end as Date,
  };
}

/** Rejects floats, NaN and booleans; accepts the numeric strings a query string produces. */
function asInteger(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    return Number(value);
  }
  return null;
}

export { asInteger };
