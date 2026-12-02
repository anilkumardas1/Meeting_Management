import { useId, useState } from 'react';
import { ApiError, api, type Room } from '../lib/api';
import { roomColorVars } from '../lib/rooms';
import type { BookingDraft } from './BookingForm';
import { defaultEndFor, minutesOf, slotTimes } from '../lib/time';

interface FindRoomProps {
  date: string;
  onDateChange: (date: string) => void;
  onChooseRoom: (draft: BookingDraft) => void;
}

type SearchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'results'; rooms: Room[]; start: string; end: string };

export function FindRoom({ date, onDateChange, onChooseRoom }: FindRoomProps) {
  const formId = useId();
  const slots = slotTimes();

  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [minCapacity, setMinCapacity] = useState('1');
  const [state, setState] = useState<SearchState>({ kind: 'idle' });

  const handleStartChange = (value: string) => {
    setStart(value);
    if (minutesOf(end) <= minutesOf(value)) setEnd(defaultEndFor(value));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setState({ kind: 'loading' });
    try {
      const rooms = await api.findAvailableRooms(date, start, end, Number(minCapacity) || 1);
      setState({ kind: 'results', rooms, start, end });
    } catch (error) {
      setState({
        kind: 'error',
        message: error instanceof ApiError ? error.message : 'The search failed. Please try again.',
      });
    }
  };

  return (
    <section className="panel" aria-labelledby={formId + '-heading'}>
      <h2 id={formId + '-heading'}>Find a room</h2>
      <p className="muted small">Rooms free for the whole window, best fit first.</p>

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor={formId + '-date'}>Date (UTC)</label>
          <input
            id={formId + '-date'}
            type="date"
            value={date}
            onChange={(event) => onDateChange(event.target.value)}
          />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor={formId + '-start'}>From (UTC)</label>
            <select
              id={formId + '-start'}
              value={start}
              onChange={(event) => handleStartChange(event.target.value)}
            >
              {slots.slice(0, -1).map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor={formId + '-end'}>To (UTC)</label>
            <select
              id={formId + '-end'}
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            >
              {slots.slice(1).map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor={formId + '-capacity'}>Min. seats</label>
            <input
              id={formId + '-capacity'}
              type="number"
              min={1}
              value={minCapacity}
              onChange={(event) => setMinCapacity(event.target.value)}
            />
          </div>
        </div>

        <button type="submit" disabled={state.kind === 'loading'}>
          {state.kind === 'loading' ? 'Searching…' : 'Search'}
        </button>
      </form>

      <div aria-live="polite">
        {state.kind === 'error' && (
          <p className="notice notice-error" role="alert">
            {state.message}
          </p>
        )}

        {state.kind === 'results' && state.rooms.length === 0 && (
          <p className="notice notice-empty">
            No room is free from {state.start} to {state.end} UTC with that capacity.
          </p>
        )}

        {state.kind === 'results' && state.rooms.length > 0 && (
          <ul className="results">
            {state.rooms.map((room) => (
              <li key={room.id} style={roomColorVars(room.id)}>
                <div>
                  <span className="room-name">
                    <span className="room-dot" aria-hidden="true" />
                    {room.name}
                  </span>
                  <span className="muted small">
                    {room.capacity} seats · floor {room.floor}
                    {room.amenities.length > 0 && ' · ' + room.amenities.join(', ')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChooseRoom({ roomId: room.id, start: state.start, end: state.end })
                  }
                >
                  Book this room
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
