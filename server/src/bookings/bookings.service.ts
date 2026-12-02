import { withTransaction } from '../db/pool.js';
import {
  checkCancellable,
  checkCapacity,
  checkNotInPast,
  checkOrganizerDailyLimit,
  checkWindow,
  conflictFailure,
  findConflict,
} from '../domain/rules.js';
import { startOfUtcDay, utcDayKey } from '../domain/time.js';
import { ApiError } from '../http/errors.js';
import { findRoomById } from '../rooms/rooms.repo.js';
import type { CreateBookingInput } from './bookings.input.js';
import {
  countOrganizerBookingsOnDay,
  findBookingById,
  findBookingByIdForUpdate,
  insertBooking,
  listConfirmedBookingsForDay,
  listConfirmedBookingsForRoomWindow,
  lockOrganizer,
  lockRoom,
  markBookingCancelled,
  type Booking,
} from './bookings.repo.js';

/** Postgres SQLSTATE for a violated EXCLUDE constraint. */
const EXCLUSION_VIOLATION = '23P01';

/**
 * Creates a confirmed booking, enforcing R1 to R7 and R9.
 *
 * Concurrency: the rules that depend on what else is already stored (R7 and R9)
 * are a read followed by a write, which is a race on its own. Both are run
 * inside one transaction that first takes a transaction-scoped advisory lock on
 * the room and then on the organizer. Locks are always taken in that order, so
 * two transactions can never hold one another's next lock and deadlock.
 * The EXCLUDE constraint on the table is a second line of defence in case a
 * future code path writes bookings without taking the lock.
 */
export async function createBooking(input: CreateBookingInput, now: Date): Promise<Booking> {
  // Rules that need nothing from the database run first: no point opening a
  // transaction to reject a booking that ends before it starts.
  const windowFailure = checkWindow(input);
  if (windowFailure) throw ApiError.fromRuleFailure(windowFailure);

  const pastFailure = checkNotInPast(input.start, now);
  if (pastFailure) throw ApiError.fromRuleFailure(pastFailure);

  return withTransaction(async (client) => {
    await lockRoom(input.roomId, client);

    const room = await findRoomById(input.roomId, client);
    if (!room) {
      throw new ApiError('ROOM_NOT_FOUND', `No room with id ${input.roomId}.`);
    }

    const capacityFailure = checkCapacity(input.attendees, room);
    if (capacityFailure) throw ApiError.fromRuleFailure(capacityFailure);

    // R9
    await lockOrganizer(input.organizerEmail, client);
    const day = startOfUtcDay(input.start);
    const organizerBookings = await countOrganizerBookingsOnDay(input.organizerEmail, day, client);
    const limitFailure = checkOrganizerDailyLimit(organizerBookings, utcDayKey(day));
    if (limitFailure) throw ApiError.fromRuleFailure(limitFailure);

    // R7
    const candidates = await listConfirmedBookingsForRoomWindow(
      input.roomId,
      input.start,
      input.end,
      client,
    );
    const conflict = findConflict(input, candidates);
    if (conflict) {
      throw ApiError.fromRuleFailure(conflictFailure(room, conflict));
    }

    try {
      return await insertBooking(input, client);
    } catch (error) {
      if ((error as { code?: string }).code === EXCLUSION_VIOLATION) {
        throw new ApiError(
          'BOOKING_CONFLICT',
          `Room ${room.name} was booked for an overlapping slot by another request.`,
        );
      }
      throw error;
    }
  });
}

/**
 * Cancels a booking. R8: a booking that has already started cannot be
 * cancelled, and cancelling an already-cancelled booking succeeds unchanged.
 */
export async function cancelBooking(id: number, now: Date): Promise<Booking> {
  return withTransaction(async (client) => {
    const booking = await findBookingByIdForUpdate(id, client);
    if (!booking) {
      throw new ApiError('BOOKING_NOT_FOUND', `No booking with id ${id}.`);
    }

    if (booking.status === 'cancelled') {
      return booking;
    }

    const failure = checkCancellable(booking, now);
    if (failure) throw ApiError.fromRuleFailure(failure);

    await markBookingCancelled(id, client);
    return { ...booking, status: 'cancelled' as const };
  });
}

export async function listBookingsForDay(day: Date, roomId: number | null): Promise<Booking[]> {
  return listConfirmedBookingsForDay(day, roomId);
}

export async function getBooking(id: number): Promise<Booking | null> {
  return findBookingById(id);
}
