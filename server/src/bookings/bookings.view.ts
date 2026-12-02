import type { Booking } from './bookings.repo.js';

/**
 * The wire format. Timestamps go out as ISO 8601 with a Z so the contract is
 * unambiguous and the browser never has to guess a zone.
 */
export interface BookingView {
  id: number;
  roomId: number;
  roomName: string;
  title: string;
  organizerEmail: string;
  attendees: number;
  start: string;
  end: string;
  status: 'confirmed' | 'cancelled';
  createdAt: string;
}

export function toBookingView(booking: Booking): BookingView {
  return {
    id: booking.id,
    roomId: booking.roomId,
    roomName: booking.roomName,
    title: booking.title,
    organizerEmail: booking.organizerEmail,
    attendees: booking.attendees,
    start: booking.start.toISOString(),
    end: booking.end.toISOString(),
    status: booking.status,
    createdAt: booking.createdAt.toISOString(),
  };
}
