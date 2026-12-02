import type pg from 'pg';
import { pool, type Db } from '../db/pool.js';
import type { ExistingBooking } from '../domain/rules.js';
import type { CreateBookingInput } from './bookings.input.js';

export type BookingStatus = 'confirmed' | 'cancelled';

export interface Booking {
  id: number;
  roomId: number;
  roomName: string;
  title: string;
  organizerEmail: string;
  attendees: number;
  start: Date;
  end: Date;
  status: BookingStatus;
  createdAt: Date;
}

interface BookingRow {
  id: string;
  room_id: number;
  room_name: string;
  title: string;
  organizer_email: string;
  attendees: number;
  starts_at: Date;
  ends_at: Date;
  status: BookingStatus;
  created_at: Date;
}

// bigserial comes back as a string from node-postgres (a bigint can exceed
// Number.MAX_SAFE_INTEGER). Ids here stay well inside the safe range, so we
// narrow once, here, instead of threading strings through the whole app.
const toBooking = (row: BookingRow): Booking => ({
  id: Number(row.id),
  roomId: row.room_id,
  roomName: row.room_name,
  title: row.title,
  organizerEmail: row.organizer_email,
  attendees: row.attendees,
  start: row.starts_at,
  end: row.ends_at,
  status: row.status,
  createdAt: row.created_at,
});

const SELECT_BOOKING = `
  SELECT b.id, b.room_id, r.name AS room_name, b.title, b.organizer_email,
         b.attendees, b.starts_at, b.ends_at, b.status, b.created_at
    FROM bookings b
    JOIN rooms r ON r.id = b.room_id
`;

export async function findBookingById(id: number, db: Db = pool): Promise<Booking | null> {
  const { rows } = await db.query<BookingRow>(`${SELECT_BOOKING} WHERE b.id = $1`, [id]);
  return rows[0] ? toBooking(rows[0]) : null;
}

/** Confirmed bookings that start on the given UTC day, optionally narrowed to one room. */
export async function listConfirmedBookingsForDay(
  day: Date,
  roomId: number | null,
  db: Db = pool,
): Promise<Booking[]> {
  const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000);
  const { rows } = await db.query<BookingRow>(
    `${SELECT_BOOKING}
      WHERE b.status = 'confirmed'
        AND b.starts_at >= $1
        AND b.starts_at < $2
        AND ($3::int IS NULL OR b.room_id = $3)
      ORDER BY b.room_id, b.starts_at`,
    [day, dayEnd, roomId],
  );
  return rows.map(toBooking);
}

/**
 * Confirmed bookings in one room that could overlap [start, end). The range
 * filter keeps the row set small; the actual overlap decision is made by the
 * pure rule in domain/rules.ts so it stays testable without a database.
 */
export async function listConfirmedBookingsForRoomWindow(
  roomId: number,
  start: Date,
  end: Date,
  db: Db = pool,
): Promise<ExistingBooking[]> {
  const { rows } = await db.query<BookingRow>(
    `${SELECT_BOOKING}
      WHERE b.status = 'confirmed'
        AND b.room_id = $1
        AND b.starts_at < $3
        AND b.ends_at > $2
      ORDER BY b.starts_at`,
    [roomId, start, end],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    roomId: row.room_id,
    start: row.starts_at,
    end: row.ends_at,
    status: row.status,
  }));
}

/** Confirmed bookings in every room that overlap the window, for the availability search. */
export async function listConfirmedBookingsInWindow(
  start: Date,
  end: Date,
  db: Db = pool,
): Promise<ExistingBooking[]> {
  const { rows } = await db.query<BookingRow>(
    `${SELECT_BOOKING}
      WHERE b.status = 'confirmed'
        AND b.starts_at < $2
        AND b.ends_at > $1
      ORDER BY b.room_id, b.starts_at`,
    [start, end],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    roomId: row.room_id,
    start: row.starts_at,
    end: row.ends_at,
    status: row.status,
  }));
}

/** R9's input. Email is compared case-insensitively; addresses are not case sensitive in practice. */
export async function countOrganizerBookingsOnDay(
  organizerEmail: string,
  day: Date,
  db: Db = pool,
): Promise<number> {
  const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000);
  const { rows } = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count
       FROM bookings
      WHERE status = 'confirmed'
        AND lower(organizer_email) = lower($1)
        AND starts_at >= $2
        AND starts_at < $3`,
    [organizerEmail, day, dayEnd],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function insertBooking(
  input: CreateBookingInput,
  client: pg.PoolClient,
): Promise<Booking> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO bookings (room_id, title, organizer_email, attendees, starts_at, ends_at, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'confirmed')
     RETURNING id`,
    [input.roomId, input.title, input.organizerEmail, input.attendees, input.start, input.end],
  );

  const created = await findBookingById(Number(rows[0]!.id), client);
  // The row was inserted in this transaction, so it is always readable here.
  return created!;
}

export async function markBookingCancelled(id: number, client: pg.PoolClient): Promise<void> {
  await client.query(
    `UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
    [id],
  );
}

/**
 * Transaction-scoped advisory locks. They are held until COMMIT or ROLLBACK and
 * live in the Postgres server, not in this process, so they serialise writers
 * across every API instance. The first argument is a namespace so the two lock
 * kinds cannot collide on the same integer.
 */
const LOCK_NAMESPACE_ROOM = 1;
const LOCK_NAMESPACE_ORGANIZER = 2;

export async function lockRoom(roomId: number, client: pg.PoolClient): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock($1, $2)', [LOCK_NAMESPACE_ROOM, roomId]);
}

export async function lockOrganizer(organizerEmail: string, client: pg.PoolClient): Promise<void> {
  // hashtext gives a stable int4 for the lock key; collisions only ever cost us
  // some extra serialisation between unrelated organizers, never correctness.
  await client.query('SELECT pg_advisory_xact_lock($1, hashtext(lower($2)))', [
    LOCK_NAMESPACE_ORGANIZER,
    organizerEmail,
  ]);
}

/** Row-locks a booking for the cancel path so two cancels cannot interleave. */
export async function findBookingByIdForUpdate(
  id: number,
  client: pg.PoolClient,
): Promise<Booking | null> {
  const { rows } = await client.query<BookingRow>(
    `${SELECT_BOOKING} WHERE b.id = $1 FOR UPDATE OF b`,
    [id],
  );
  return rows[0] ? toBooking(rows[0]) : null;
}
