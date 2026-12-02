import type { Booking, Room } from '../lib/api';
import { roomColorVars } from '../lib/rooms';
import {
  formatDuration,
  hourLabels,
  percentOfBusinessDay,
  timeOfIso,
} from '../lib/time';

interface ScheduleProps {
  rooms: Room[];
  bookings: Booking[];
  loading: boolean;
  onSelectBooking: (booking: Booking) => void;
}

export function Schedule({ rooms, bookings, loading, onSelectBooking }: ScheduleProps) {
  const hours = hourLabels();

  if (loading) {
    return (
      <div className="panel schedule" aria-busy="true">
        <p className="muted">Loading the day…</p>
        <div className="skeleton-rows">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="skeleton" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="panel schedule">
      <div className="schedule-scroll">
        <div className="schedule-grid">
          <div className="schedule-corner" aria-hidden="true" />
          <div className="schedule-hours">
            {hours.map((hour) => (
              <span key={hour} className="schedule-hour">
                {hour}
              </span>
            ))}
          </div>

          {rooms.map((room) => {
            const roomBookings = bookings.filter((booking) => booking.roomId === room.id);
            return (
              <div className="schedule-row" key={room.id} style={roomColorVars(room.id)}>
                <div className="schedule-room">
                  <span className="room-name">
                    <span className="room-dot" aria-hidden="true" />
                    {room.name}
                  </span>
                  <span className="muted small">
                    {room.capacity} seats · floor {room.floor}
                  </span>
                  {room.amenities.length > 0 && (
                    <span className="amenities">{room.amenities.join(' · ')}</span>
                  )}
                </div>

                <div className="schedule-track">
                  {hours.slice(1).map((hour) => (
                    <span key={hour} className="track-line" aria-hidden="true" />
                  ))}

                  {roomBookings.length === 0 && (
                    <span className="track-empty muted small">Free all day</span>
                  )}

                  {roomBookings.map((booking) => {
                    const left = percentOfBusinessDay(booking.start);
                    const right = percentOfBusinessDay(booking.end);
                    return (
                      <button
                        type="button"
                        key={booking.id}
                        className="booking"
                        style={{ left: left + '%', width: Math.max(right - left, 2) + '%' }}
                        onClick={() => onSelectBooking(booking)}
                        title={
                          booking.title +
                          ' · ' +
                          timeOfIso(booking.start) +
                          '–' +
                          timeOfIso(booking.end) +
                          ' UTC'
                        }
                      >
                        <span className="booking-title">{booking.title}</span>
                        <span className="booking-time">
                          {timeOfIso(booking.start)}–{timeOfIso(booking.end)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <details className="schedule-list">
        <summary>
          {bookings.length === 0
            ? 'No bookings on this day'
            : bookings.length + (bookings.length === 1 ? ' booking' : ' bookings') + ' as a list'}
        </summary>
        <ul>
          {bookings.map((booking) => (
            <li key={booking.id} style={roomColorVars(booking.roomId)}>
              <span className="room-dot" aria-hidden="true" />
              <button type="button" className="link" onClick={() => onSelectBooking(booking)}>
                {booking.roomName}: {booking.title}, {timeOfIso(booking.start)}–
                {timeOfIso(booking.end)} UTC ({formatDuration(booking.start, booking.end)}), booked
                by {booking.organizerEmail}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
