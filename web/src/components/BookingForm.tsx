import { useEffect, useId, useState } from 'react';
import { ApiError, api, type Booking, type Room } from '../lib/api';
import { defaultEndFor, formatDayLabel, minutesOf, slotTimes, toIsoUtc } from '../lib/time';

export interface BookingDraft {
  roomId: number;
  start: string;
  end: string;
}

interface BookingFormProps {
  rooms: Room[];
  date: string;
  draft: BookingDraft | null;
  onCreated: (booking: Booking) => void;
}

interface FormState {
  roomId: string;
  title: string;
  organizerEmail: string;
  attendees: string;
  start: string;
  end: string;
}

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

const emptyForm = (): FormState => ({
  roomId: '',
  title: '',
  organizerEmail: '',
  attendees: '1',
  start: '09:00',
  end: '10:00',
});

export function BookingForm({ rooms, date, draft, onCreated }: BookingFormProps) {
  const formId = useId();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setForm((current) => ({
      ...current,
      roomId: String(draft.roomId),
      start: draft.start,
      end: draft.end,
    }));
    setFieldErrors({});
    setServerError(null);
  }, [draft]);

  const slots = slotTimes();
  const selectedRoom = rooms.find((room) => room.id === Number(form.roomId));

  const update = (field: keyof FormState, value: string) => {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (field === 'start' && minutesOf(next.end) <= minutesOf(value)) {
        next.end = defaultEndFor(value);
      }
      return next;
    });
    setFieldErrors((current) => {
      const { [field]: _removed, ...rest } = current;
      return rest;
    });
  };

  const validate = (): Record<string, string> => {
    const errors: Record<string, string> = {};

    if (!form.roomId) errors.roomId = 'Choose a room.';

    const title = form.title.trim();
    if (title.length === 0) errors.title = 'Give the meeting a title.';
    else if (title.length > 100) errors.title = 'Keep the title to 100 characters or fewer.';

    if (!EMAIL.test(form.organizerEmail.trim())) {
      errors.organizerEmail = 'Enter a valid email address.';
    }

    const attendees = Number(form.attendees);
    if (!Number.isInteger(attendees) || attendees < 1) {
      errors.attendees = 'At least one attendee.';
    } else if (selectedRoom && attendees > selectedRoom.capacity) {
      errors.attendees = selectedRoom.name + ' seats ' + selectedRoom.capacity + '.';
    }

    const duration = minutesOf(form.end) - minutesOf(form.start);
    if (duration <= 0) errors.end = 'The end must be after the start.';
    else if (duration > 240) errors.end = 'A booking can last at most 4 hours.';

    return errors;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setServerError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const booking = await api.createBooking({
        roomId: Number(form.roomId),
        title: form.title.trim(),
        organizerEmail: form.organizerEmail.trim(),
        attendees: Number(form.attendees),
        start: toIsoUtc(date, form.start),
        end: toIsoUtc(date, form.end),
      });
      onCreated(booking);
      setForm((current) => ({ ...emptyForm(), organizerEmail: current.organizerEmail }));
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
        setFieldErrors(error.fields);
      } else {
        setServerError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fieldProps = (field: keyof FormState) => ({
    id: formId + '-' + field,
    'aria-invalid': fieldErrors[field] ? true : undefined,
    'aria-describedby': fieldErrors[field] ? formId + '-' + field + '-error' : undefined,
  });

  const errorFor = (field: keyof FormState) =>
    fieldErrors[field] ? (
      <p className="field-error" id={formId + '-' + field + '-error'}>
        {fieldErrors[field]}
      </p>
    ) : null;

  return (
    <section className="panel" aria-labelledby={formId + '-heading'}>
      <h2 id={formId + '-heading'}>New booking</h2>
      <p className="muted small">{formatDayLabel(date)} · all times UTC</p>

      <form onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor={formId + '-roomId'}>Room</label>
          <select
            {...fieldProps('roomId')}
            value={form.roomId}
            onChange={(event) => update('roomId', event.target.value)}
          >
            <option value="">Choose a room…</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name} — {room.capacity} seats, floor {room.floor}
              </option>
            ))}
          </select>
          {errorFor('roomId')}
        </div>

        <div className="field">
          <label htmlFor={formId + '-title'}>Title</label>
          <input
            {...fieldProps('title')}
            type="text"
            maxLength={100}
            value={form.title}
            onChange={(event) => update('title', event.target.value)}
            placeholder="Sprint planning"
          />
          {errorFor('title')}
        </div>

        <div className="field">
          <label htmlFor={formId + '-organizerEmail'}>Organizer email</label>
          <input
            {...fieldProps('organizerEmail')}
            type="email"
            value={form.organizerEmail}
            onChange={(event) => update('organizerEmail', event.target.value)}
            placeholder="sam@example.com"
          />
          {errorFor('organizerEmail')}
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor={formId + '-attendees'}>Attendees</label>
            <input
              {...fieldProps('attendees')}
              type="number"
              min={1}
              value={form.attendees}
              onChange={(event) => update('attendees', event.target.value)}
            />
            {errorFor('attendees')}
          </div>

          <div className="field">
            <label htmlFor={formId + '-start'}>Start (UTC)</label>
            <select
              {...fieldProps('start')}
              value={form.start}
              onChange={(event) => update('start', event.target.value)}
            >
              {slots.slice(0, -1).map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
            {errorFor('start')}
          </div>

          <div className="field">
            <label htmlFor={formId + '-end'}>End (UTC)</label>
            <select
              {...fieldProps('end')}
              value={form.end}
              onChange={(event) => update('end', event.target.value)}
            >
              {slots.slice(1).map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
            {errorFor('end')}
          </div>
        </div>

        {serverError && (
          <p className="notice notice-error" role="alert">
            {serverError}
          </p>
        )}

        <button type="submit" className="primary" disabled={submitting}>
          {submitting ? 'Booking…' : 'Book the room'}
        </button>
      </form>
    </section>
  );
}
