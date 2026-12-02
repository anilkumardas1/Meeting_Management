import { useEffect, useRef, useState } from 'react';
import { ApiError, api, type Booking } from '../lib/api';
import { roomColorVars } from '../lib/rooms';
import { formatDuration, timeOfIso } from '../lib/time';

interface CancelDialogProps {
  booking: Booking | null;
  onClose: () => void;
  onCancelled: (booking: Booking) => void;
}

export function CancelDialog({ booking, onClose, onCancelled }: CancelDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (booking && !dialog.open) {
      setError(null);
      dialog.showModal();
    } else if (!booking && dialog.open) {
      dialog.close();
    }
  }, [booking]);

  const handleConfirm = async () => {
    if (!booking) return;
    setSubmitting(true);
    setError(null);
    try {
      const cancelled = await api.cancelBooking(booking.id);
      onCancelled(cancelled);
    } catch (err) {
      // R8 rejections land here: a meeting that has already started cannot be cancelled.
      setError(err instanceof ApiError ? err.message : 'The booking could not be cancelled.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={ref}
      className="dialog"
      style={booking ? roomColorVars(booking.roomId) : undefined}
      onCancel={onClose}
      onClose={onClose}
    >
      {booking && (
        <>
          <h2>Cancel this booking?</h2>
          <dl className="booking-details">
            <dt>Meeting</dt>
            <dd>{booking.title}</dd>
            <dt>Room</dt>
            <dd>
              <span className="room-dot" aria-hidden="true" />
              {booking.roomName}
            </dd>
            <dt>When</dt>
            <dd>
              {timeOfIso(booking.start)}–{timeOfIso(booking.end)} UTC (
              {formatDuration(booking.start, booking.end)})
            </dd>
            <dt>Organizer</dt>
            <dd>{booking.organizerEmail}</dd>
            <dt>Attendees</dt>
            <dd>{booking.attendees}</dd>
          </dl>

          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}

          <div className="dialog-actions">
            <button type="button" onClick={onClose} disabled={submitting}>
              Keep the booking
            </button>
            <button type="button" className="danger" onClick={handleConfirm} disabled={submitting}>
              {submitting ? 'Cancelling…' : 'Cancel the booking'}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
