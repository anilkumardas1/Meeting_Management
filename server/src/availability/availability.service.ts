import { listConfirmedBookingsInWindow } from '../bookings/bookings.repo.js';
import { checkWindow, overlaps } from '../domain/rules.js';
import type { RuleFailure } from '../domain/rules.js';
import { listRoomsByCapacity, type Room } from '../rooms/rooms.repo.js';

export interface AvailabilityQuery {
  start: Date;
  end: Date;
  minCapacity: number;
}

/**
 * Rooms free for the whole window with enough capacity.
 *
 * The window is held to the same time rules as a booking (R1 to R4) so the
 * search cannot suggest a slot that could never be booked. R5 is deliberately
 * not applied: looking at a past window is a reasonable read-only question.
 */
export function validateAvailabilityWindow(query: AvailabilityQuery): RuleFailure | null {
  return checkWindow(query);
}

export async function findAvailableRooms(query: AvailabilityQuery): Promise<Room[]> {
  // Ordered smallest-sufficient-capacity first by the query, so the best fit
  // for the group is listed first.
  const rooms = await listRoomsByCapacity(query.minCapacity);
  const busy = await listConfirmedBookingsInWindow(query.start, query.end);

  const busyRoomIds = new Set(
    busy.filter((booking) => overlaps(query, booking)).map((booking) => booking.roomId),
  );

  return rooms.filter((room) => !busyRoomIds.has(room.id));
}
