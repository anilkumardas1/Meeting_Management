export interface Room {
  id: number;
  name: string;
  capacity: number;
  floor: number;
  amenities: string[];
}

export interface Booking {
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

export interface CreateBookingRequest {
  roomId: number;
  title: string;
  organizerEmail: string;
  attendees: number;
  start: string;
  end: string;
}

/**
 * The server's error envelope, surfaced as a throwable. `fields` is only
 * present on VALIDATION_ERROR and lets the form highlight the offending inputs
 * instead of showing one generic message.
 */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE_URL + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    // fetch only rejects on a transport failure, which is worth distinguishing
    // from a server that answered with an error.
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the booking service.');
  }

  const body = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    const error = body?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'UNKNOWN_ERROR',
      error?.message ?? 'The request failed.',
      error?.details?.fields ?? {},
    );
  }

  return body as T;
}

export const api = {
  listRooms: () => send<{ rooms: Room[] }>('/api/rooms').then((data) => data.rooms),

  listBookings: (date: string) =>
    send<{ bookings: Booking[] }>('/api/bookings?date=' + date).then((data) => data.bookings),

  createBooking: (input: CreateBookingRequest) =>
    send<{ booking: Booking }>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(input),
    }).then((data) => data.booking),

  cancelBooking: (id: number) =>
    send<{ booking: Booking }>('/api/bookings/' + id, { method: 'DELETE' }).then(
      (data) => data.booking,
    ),

  findAvailableRooms: (date: string, start: string, end: string, minCapacity: number) => {
    const query = new URLSearchParams({
      date,
      start,
      end,
      minCapacity: String(minCapacity),
    });
    return send<{ rooms: Room[] }>('/api/availability?' + query).then((data) => data.rooms);
  },
};
