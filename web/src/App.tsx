import { useCallback, useEffect, useState } from 'react';
import { BookingForm, type BookingDraft } from './components/BookingForm';
import { CancelDialog } from './components/CancelDialog';
import { FindRoom } from './components/FindRoom';
import { Schedule } from './components/Schedule';
import { ApiError, api, type Booking, type Room } from './lib/api';
import { formatDayLabel, timeOfIso, todayUtc } from './lib/time';

function shiftDay(date: string, days: number): string {
  const shifted = new Date(date + 'T00:00:00Z');
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

export default function App() {
  const [date, setDate] = useState(todayUtc);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);

  const load = useCallback(async (day: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      // Rooms are static, but fetching them together keeps the day view
      // consistent: one failure, one error state, one retry.
      const [loadedRooms, loadedBookings] = await Promise.all([
        api.listRooms(),
        api.listBookings(day),
      ]);
      setRooms(loadedRooms);
      setBookings(loadedBookings);
    } catch (error) {
      setLoadError(
        error instanceof ApiError ? error.message : 'Could not load the schedule.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(date);
  }, [date, load]);

  // F5: the view updates from the server's response, with no manual refresh.
  const handleCreated = (booking: Booking) => {
    setDraft(null);
    setFlash(
      booking.title +
        ' booked in ' +
        booking.roomName +
        ', ' +
        timeOfIso(booking.start) +
        '–' +
        timeOfIso(booking.end) +
        ' UTC.',
    );
    if (booking.start.slice(0, 10) === date) {
      setBookings((current) =>
        [...current, booking].sort((a, b) => a.start.localeCompare(b.start)),
      );
    } else {
      // The booking landed on another day; follow it there.
      setDate(booking.start.slice(0, 10));
    }
  };

  const handleCancelled = (booking: Booking) => {
    setBookings((current) => current.filter((item) => item.id !== booking.id));
    setBookingToCancel(null);
    setFlash(booking.title + ' in ' + booking.roomName + ' was cancelled.');
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <h1>Meeting rooms</h1>
            <p className="muted">Book a meeting room without double-booking it.</p>
          </div>
        </div>
        <span className="utc-badge" title="Every time in this application is UTC">
          All times UTC
        </span>
      </header>

      <div className="toolbar panel">
        <button type="button" onClick={() => setDate(shiftDay(date, -1))}>
          ← Previous day
        </button>

        <div className="field inline">
          <label htmlFor="day-picker">Day (UTC)</label>
          <input
            id="day-picker"
            type="date"
            value={date}
            onChange={(event) => event.target.value && setDate(event.target.value)}
          />
        </div>

        <button type="button" onClick={() => setDate(shiftDay(date, 1))}>
          Next day →
        </button>

        <button type="button" className="link" onClick={() => setDate(todayUtc())}>
          Today
        </button>

        <span className="toolbar-spacer" />
        <strong className="day-label">{formatDayLabel(date)}</strong>
      </div>

      <div aria-live="polite" className="live-region">
        {flash && (
          <p className="notice notice-success">
            {flash}
            <button type="button" className="link" onClick={() => setFlash(null)}>
              Dismiss
            </button>
          </p>
        )}
        {loadError && (
          <p className="notice notice-error" role="alert">
            {loadError}
            <button type="button" className="link" onClick={() => void load(date)}>
              Try again
            </button>
          </p>
        )}
      </div>

      <main className="layout">
        <Schedule
          rooms={rooms}
          bookings={bookings}
          loading={loading}
          onSelectBooking={setBookingToCancel}
        />

        <aside className="sidebar">
          <FindRoom date={date} onDateChange={setDate} onChooseRoom={setDraft} />
          <BookingForm rooms={rooms} date={date} draft={draft} onCreated={handleCreated} />
        </aside>
      </main>

      <CancelDialog
        booking={bookingToCancel}
        onClose={() => setBookingToCancel(null)}
        onCancelled={handleCancelled}
      />

      <footer className="app-footer muted small">
        Business hours are 08:00 to 20:00 UTC. Bookings run in 15-minute steps, last 15 minutes to
        4 hours, and an organizer may hold 3 per day.
      </footer>
    </div>
  );
}
