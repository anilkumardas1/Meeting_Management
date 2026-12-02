import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingForm } from './BookingForm';
import { ApiError, api, type Room } from '../lib/api';

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api');
  return { ...actual, api: { ...actual.api, createBooking: vi.fn() } };
});

const rooms: Room[] = [
  { id: 1, name: 'Atlas', capacity: 4, floor: 1, amenities: ['monitor'] },
  { id: 2, name: 'Borealis', capacity: 8, floor: 1, amenities: ['projector'] },
];

const createBooking = vi.mocked(api.createBooking);

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText('Room'), '1');
  await user.type(screen.getByLabelText('Title'), 'Sprint planning');
  await user.type(screen.getByLabelText('Organizer email'), 'sam@example.com');
}

beforeEach(() => {
  createBooking.mockReset();
});

describe('BookingForm', () => {
  it('catches invalid input before calling the server', async () => {
    const user = userEvent.setup();
    render(<BookingForm rooms={rooms} date="2030-05-14" draft={null} onCreated={vi.fn()} />);

    await user.type(screen.getByLabelText('Organizer email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Book the room' }));

    expect(await screen.findByText('Choose a room.')).toBeInTheDocument();
    expect(screen.getByText('Give the meeting a title.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it('will not let attendees exceed the chosen room', async () => {
    const user = userEvent.setup();
    render(<BookingForm rooms={rooms} date="2030-05-14" draft={null} onCreated={vi.fn()} />);

    await fillValidForm(user);
    await user.clear(screen.getByLabelText('Attendees'));
    await user.type(screen.getByLabelText('Attendees'), '6');
    await user.click(screen.getByRole('button', { name: 'Book the room' }));

    expect(await screen.findByText('Atlas seats 4.')).toBeInTheDocument();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it('shows the server message when the slot is already taken', async () => {
    const user = userEvent.setup();
    createBooking.mockRejectedValue(
      new ApiError(409, 'BOOKING_CONFLICT', 'Room Atlas is already booked from 10:00 to 11:00 UTC.'),
    );

    render(<BookingForm rooms={rooms} date="2030-05-14" draft={null} onCreated={vi.fn()} />);
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Book the room' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Room Atlas is already booked from 10:00 to 11:00 UTC.',
    );
  });

  it('sends UTC timestamps built from the selected day and slots', async () => {
    const user = userEvent.setup();
    createBooking.mockResolvedValue({
      id: 1,
      roomId: 1,
      roomName: 'Atlas',
      title: 'Sprint planning',
      organizerEmail: 'sam@example.com',
      attendees: 1,
      start: '2030-05-14T09:00:00.000Z',
      end: '2030-05-14T10:00:00.000Z',
      status: 'confirmed',
      createdAt: '2030-05-01T00:00:00.000Z',
    });
    const onCreated = vi.fn();

    render(<BookingForm rooms={rooms} date="2030-05-14" draft={null} onCreated={onCreated} />);
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Book the room' }));

    expect(createBooking).toHaveBeenCalledWith({
      roomId: 1,
      title: 'Sprint planning',
      organizerEmail: 'sam@example.com',
      attendees: 1,
      start: '2030-05-14T09:00:00Z',
      end: '2030-05-14T10:00:00Z',
    });
    expect(onCreated).toHaveBeenCalled();
  });
});
