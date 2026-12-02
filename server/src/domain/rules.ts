/**
 * The booking rules, R1 to R9.
 *
 * Nothing in this file touches HTTP or the database. Every function takes plain
 * values and returns either null (the rule holds) or a RuleFailure describing
 * what went wrong, so the rules can be tested directly and reused by both the
 * create endpoint and the availability search.
 */
import {
  BUSINESS_END_MINUTE,
  BUSINESS_START_MINUTE,
  formatUtcTime,
  isOnSlotBoundary,
  minuteOfUtcDay,
  minutesBetween,
  utcDayKey,
} from './time.js';

export const MIN_DURATION_MINUTES = 15;
export const MAX_DURATION_MINUTES = 4 * 60;
export const MAX_BOOKINGS_PER_ORGANIZER_PER_DAY = 3;

export type RuleCode =
  | 'END_BEFORE_START'
  | 'NOT_ON_SLOT_BOUNDARY'
  | 'DURATION_OUT_OF_RANGE'
  | 'OUTSIDE_BUSINESS_HOURS'
  | 'SPANS_MULTIPLE_DAYS'
  | 'START_IN_PAST'
  | 'CAPACITY_EXCEEDED'
  | 'BOOKING_CONFLICT'
  | 'BOOKING_ALREADY_STARTED'
  | 'ORGANIZER_DAILY_LIMIT';

export interface RuleFailure {
  code: RuleCode;
  message: string;
  details?: Record<string, unknown>;
}

/** The shape the overlap check needs. The repository returns rows that satisfy it. */
export interface TimeSlot {
  start: Date;
  end: Date;
}

export interface ExistingBooking extends TimeSlot {
  id: number;
  roomId: number;
  status: 'confirmed' | 'cancelled';
}

export interface RoomCapacity {
  id: number;
  name: string;
  capacity: number;
}

/**
 * R1 to R4. The availability search reuses this for its requested window,
 * which is why it is not folded into the create-booking path.
 */
export function checkWindow(slot: TimeSlot): RuleFailure | null {
  const { start, end } = slot;

  // R1
  if (end.getTime() <= start.getTime()) {
    return {
      code: 'END_BEFORE_START',
      message: 'End time must be after start time.',
    };
  }

  // R2
  if (!isOnSlotBoundary(start) || !isOnSlotBoundary(end)) {
    return {
      code: 'NOT_ON_SLOT_BOUNDARY',
      message: 'Times must fall on 15-minute boundaries (:00, :15, :30, :45) with zero seconds.',
    };
  }

  // R3
  const duration = minutesBetween(start, end);
  if (duration < MIN_DURATION_MINUTES || duration > MAX_DURATION_MINUTES) {
    return {
      code: 'DURATION_OUT_OF_RANGE',
      message: `A booking must last between ${MIN_DURATION_MINUTES} minutes and ${MAX_DURATION_MINUTES / 60} hours.`,
      details: { durationMinutes: duration },
    };
  }

  // R4, same UTC day. Checked before business hours so a booking that runs past
  // midnight gets the more specific message.
  if (utcDayKey(start) !== utcDayKey(end)) {
    return {
      code: 'SPANS_MULTIPLE_DAYS',
      message: 'A booking must start and end on the same UTC day.',
    };
  }

  // R4, business hours.
  if (minuteOfUtcDay(start) < BUSINESS_START_MINUTE || minuteOfUtcDay(end) > BUSINESS_END_MINUTE) {
    return {
      code: 'OUTSIDE_BUSINESS_HOURS',
      message: 'A booking must fall entirely within business hours, 08:00 to 20:00 UTC.',
    };
  }

  return null;
}

/** R5. `now` is passed in rather than read from the clock so tests stay deterministic. */
export function checkNotInPast(start: Date, now: Date): RuleFailure | null {
  if (start.getTime() < now.getTime()) {
    return {
      code: 'START_IN_PAST',
      message: 'A booking cannot start in the past.',
    };
  }
  return null;
}

/** R6 */
export function checkCapacity(attendees: number, room: RoomCapacity): RuleFailure | null {
  if (attendees > room.capacity) {
    return {
      code: 'CAPACITY_EXCEEDED',
      message: `${room.name} seats ${room.capacity}; you asked for ${attendees} attendees.`,
      details: { roomCapacity: room.capacity, attendees },
    };
  }
  return null;
}

/**
 * R7, the core of the exercise. Two half-open intervals [start, end) overlap
 * when each one starts before the other ends. Using strict `<` on both sides is
 * what makes back-to-back bookings legal: 10:00-11:00 and 11:00-12:00 do not
 * overlap, while 10:15-10:45 and 09:00-12:00 both do.
 */
export function overlaps(a: TimeSlot, b: TimeSlot): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

/**
 * R7 against a set of existing bookings for one room. Cancelled bookings never
 * block a slot, so they are filtered out here rather than relied on at the call site.
 */
export function findConflict(
  candidate: TimeSlot,
  existing: readonly ExistingBooking[],
): ExistingBooking | null {
  for (const booking of existing) {
    if (booking.status !== 'confirmed') continue;
    if (overlaps(candidate, booking)) return booking;
  }
  return null;
}

export function conflictFailure(room: RoomCapacity, conflict: ExistingBooking): RuleFailure {
  return {
    code: 'BOOKING_CONFLICT',
    message: `Room ${room.name} is already booked from ${formatUtcTime(conflict.start)} to ${formatUtcTime(conflict.end)} UTC.`,
    details: { conflictingBookingId: conflict.id },
  };
}

/**
 * R8. Cancelling an already-cancelled booking is a no-op that succeeds, so the
 * caller checks status before calling this.
 */
export function checkCancellable(booking: TimeSlot, now: Date): RuleFailure | null {
  if (booking.start.getTime() <= now.getTime()) {
    return {
      code: 'BOOKING_ALREADY_STARTED',
      message: 'A booking that has already started cannot be cancelled.',
    };
  }
  return null;
}

/** R9 */
export function checkOrganizerDailyLimit(
  confirmedBookingsThatDay: number,
  day: string,
): RuleFailure | null {
  if (confirmedBookingsThatDay >= MAX_BOOKINGS_PER_ORGANIZER_PER_DAY) {
    return {
      code: 'ORGANIZER_DAILY_LIMIT',
      message: `An organizer may hold at most ${MAX_BOOKINGS_PER_ORGANIZER_PER_DAY} confirmed bookings starting on ${day} UTC.`,
      details: { limit: MAX_BOOKINGS_PER_ORGANIZER_PER_DAY, existing: confirmedBookingsThatDay },
    };
  }
  return null;
}
