import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeTestDatabase, resetBookings, setupTestDatabase } from './helpers/testDb.js';

const app = createApp();

// A fixed far-future weekday keeps R5 out of the way without freezing the clock.
const DAY = '2030-05-14';
const ATLAS = 1; // capacity 4
const BOREALIS = 2; // capacity 8
const EMBER = 5; // capacity 2

const booking = (overrides: Record<string, unknown> = {}) => ({
  roomId: ATLAS,
  title: 'Sprint planning',
  organizerEmail: 'sam@example.com',
  attendees: 4,
  start: DAY + 'T10:00:00Z',
  end: DAY + 'T11:00:00Z',
  ...overrides,
});

beforeAll(setupTestDatabase);
beforeEach(resetBookings);
afterAll(closeTestDatabase);

describe('GET /api/rooms', () => {
  it('returns the seeded rooms', async () => {
    const res = await request(app).get('/api/rooms').expect(200);

    expect(res.body.rooms).toHaveLength(5);
    expect(res.body.rooms.map((room: { name: string }) => room.name)).toContain('Atlas');
    expect(res.body.rooms.find((room: { name: string }) => room.name === 'Ember')).toMatchObject({
      capacity: 2,
      floor: 2,
      amenities: [],
    });
  });
});

describe('POST /api/bookings', () => {
  it('creates a confirmed booking', async () => {
    const res = await request(app).post('/api/bookings').send(booking()).expect(201);

    expect(res.body.booking).toMatchObject({
      roomId: ATLAS,
      roomName: 'Atlas',
      status: 'confirmed',
      start: DAY + 'T10:00:00.000Z',
    });
    expect(res.body.booking.id).toBeGreaterThan(0);
  });

  it('rejects an overlapping booking with 409 and names the conflict', async () => {
    const first = await request(app).post('/api/bookings').send(booking()).expect(201);

    const res = await request(app)
      .post('/api/bookings')
      .send(booking({ start: DAY + 'T10:30:00Z', end: DAY + 'T11:30:00Z' }))
      .expect(409);

    expect(res.body.error.code).toBe('BOOKING_CONFLICT');
    expect(res.body.error.message).toContain('Atlas');
    expect(res.body.error.details.conflictingBookingId).toBe(first.body.booking.id);
  });

  it('allows a back-to-back booking', async () => {
    await request(app).post('/api/bookings').send(booking()).expect(201);
    await request(app)
      .post('/api/bookings')
      .send(booking({ start: DAY + 'T11:00:00Z', end: DAY + 'T12:00:00Z' }))
      .expect(201);
  });

  it('allows the same slot in a different room', async () => {
    await request(app).post('/api/bookings').send(booking()).expect(201);
    await request(app).post('/api/bookings').send(booking({ roomId: BOREALIS })).expect(201);
  });

  it('does not let a cancelled booking block the slot', async () => {
    const created = await request(app).post('/api/bookings').send(booking()).expect(201);
    await request(app).delete('/api/bookings/' + created.body.booking.id).expect(200);

    await request(app).post('/api/bookings').send(booking()).expect(201);
  });

  it('reports every invalid field at once', async () => {
    const res = await request(app)
      .post('/api/bookings')
      .send(booking({ title: '   ', organizerEmail: 'not-an-email', attendees: 0 }))
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details.fields).sort()).toEqual([
      'attendees',
      'organizerEmail',
      'title',
    ]);
  });

  it('rejects more attendees than the room seats', async () => {
    const res = await request(app)
      .post('/api/bookings')
      .send(booking({ roomId: EMBER, attendees: 3 }))
      .expect(400);

    expect(res.body.error.code).toBe('CAPACITY_EXCEEDED');
  });

  it('rejects a booking outside business hours', async () => {
    const res = await request(app)
      .post('/api/bookings')
      .send(booking({ start: DAY + 'T07:00:00Z', end: DAY + 'T08:00:00Z' }))
      .expect(400);

    expect(res.body.error.code).toBe('OUTSIDE_BUSINESS_HOURS');
  });

  it('rejects a start in the past', async () => {
    const res = await request(app)
      .post('/api/bookings')
      .send(booking({ start: '2020-05-14T10:00:00Z', end: '2020-05-14T11:00:00Z' }))
      .expect(400);

    expect(res.body.error.code).toBe('START_IN_PAST');
  });

  it('returns 404 for an unknown room', async () => {
    const res = await request(app).post('/api/bookings').send(booking({ roomId: 999 })).expect(404);

    expect(res.body.error.code).toBe('ROOM_NOT_FOUND');
  });

  it('enforces the organizer daily limit with 409', async () => {
    for (const [start, end] of [
      ['08:00', '09:00'],
      ['09:00', '10:00'],
      ['10:00', '11:00'],
    ]) {
      await request(app)
        .post('/api/bookings')
        .send(booking({ start: DAY + 'T' + start + ':00Z', end: DAY + 'T' + end + ':00Z' }))
        .expect(201);
    }

    const res = await request(app)
      .post('/api/bookings')
      .send(booking({ roomId: BOREALIS, start: DAY + 'T13:00:00Z', end: DAY + 'T14:00:00Z' }))
      .expect(409);

    expect(res.body.error.code).toBe('ORGANIZER_DAILY_LIMIT');
  });

  it('counts the organizer limit per day, not overall', async () => {
    for (const [start, end] of [
      ['08:00', '09:00'],
      ['09:00', '10:00'],
      ['10:00', '11:00'],
    ]) {
      await request(app)
        .post('/api/bookings')
        .send(booking({ start: DAY + 'T' + start + ':00Z', end: DAY + 'T' + end + ':00Z' }))
        .expect(201);
    }

    await request(app)
      .post('/api/bookings')
      .send(booking({ start: '2030-05-15T10:00:00Z', end: '2030-05-15T11:00:00Z' }))
      .expect(201);
  });
});

describe('GET /api/bookings', () => {
  it('requires a date', async () => {
    const res = await request(app).get('/api/bookings').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns confirmed bookings for the day and can filter by room', async () => {
    await request(app).post('/api/bookings').send(booking()).expect(201);
    await request(app)
      .post('/api/bookings')
      .send(booking({ roomId: BOREALIS, organizerEmail: 'lee@example.com' }))
      .expect(201);

    const all = await request(app).get('/api/bookings?date=' + DAY).expect(200);
    expect(all.body.bookings).toHaveLength(2);

    const atlasOnly = await request(app)
      .get('/api/bookings?date=' + DAY + '&roomId=' + ATLAS)
      .expect(200);
    expect(atlasOnly.body.bookings).toHaveLength(1);
    expect(atlasOnly.body.bookings[0].roomName).toBe('Atlas');

    const otherDay = await request(app).get('/api/bookings?date=2030-05-15').expect(200);
    expect(otherDay.body.bookings).toHaveLength(0);
  });
});

describe('DELETE /api/bookings/:id', () => {
  it('cancels a booking and is idempotent', async () => {
    const created = await request(app).post('/api/bookings').send(booking()).expect(201);
    const id = created.body.booking.id;

    const first = await request(app).delete('/api/bookings/' + id).expect(200);
    expect(first.body.booking.status).toBe('cancelled');

    const second = await request(app).delete('/api/bookings/' + id).expect(200);
    expect(second.body.booking.status).toBe('cancelled');

    const day = await request(app).get('/api/bookings?date=' + DAY).expect(200);
    expect(day.body.bookings).toHaveLength(0);
  });

  it('returns 404 for an unknown booking', async () => {
    const res = await request(app).delete('/api/bookings/4242').expect(404);
    expect(res.body.error.code).toBe('BOOKING_NOT_FOUND');
  });
});

describe('GET /api/availability', () => {
  it('lists free rooms with the best fit first', async () => {
    const res = await request(app)
      .get('/api/availability?date=' + DAY + '&start=10:00&end=11:00&minCapacity=5')
      .expect(200);

    expect(res.body.rooms.map((room: { name: string }) => room.name)).toEqual([
      'Borealis',
      'Cascade',
      'Delta',
    ]);
  });

  it('excludes a room that is busy for part of the window', async () => {
    await request(app)
      .post('/api/bookings')
      .send(booking({ roomId: BOREALIS, start: DAY + 'T10:30:00Z', end: DAY + 'T11:00:00Z' }))
      .expect(201);

    const res = await request(app)
      .get('/api/availability?date=' + DAY + '&start=10:00&end=11:00&minCapacity=5')
      .expect(200);

    expect(res.body.rooms.map((room: { name: string }) => room.name)).toEqual(['Cascade', 'Delta']);
  });

  it('still offers a room that is booked back-to-back with the window', async () => {
    await request(app)
      .post('/api/bookings')
      .send(booking({ roomId: BOREALIS, start: DAY + 'T11:00:00Z', end: DAY + 'T12:00:00Z' }))
      .expect(201);

    const res = await request(app)
      .get('/api/availability?date=' + DAY + '&start=10:00&end=11:00&minCapacity=5')
      .expect(200);

    expect(res.body.rooms.map((room: { name: string }) => room.name)).toContain('Borealis');
  });

  it('holds the window to the same time rules as a booking', async () => {
    const res = await request(app)
      .get('/api/availability?date=' + DAY + '&start=10:05&end=11:00')
      .expect(400);

    expect(res.body.error.code).toBe('NOT_ON_SLOT_BOUNDARY');
  });
});
