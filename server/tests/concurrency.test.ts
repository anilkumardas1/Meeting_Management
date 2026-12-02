import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeTestDatabase, resetBookings, setupTestDatabase } from './helpers/testDb.js';

/**
 * Check-then-insert is a race. These tests fire genuinely simultaneous requests
 * and assert that the database, not luck, decides the winner.
 *
 * I checked that they are worth their keep by breaking the implementation on
 * purpose. Commenting out lockOrganizer makes the R9 test fail immediately:
 * five requests all read "two bookings so far" and all five are confirmed.
 * Commenting out lockRoom does not fail the overlap test, because the EXCLUDE
 * constraint still refuses the losing writes — which is the point of having
 * both. The lock is what turns those losses into a deliberate 409 that names
 * the conflicting booking instead of a constraint violation caught on the way out.
 */
const app = createApp();

const DAY = '2030-06-10';
const ATLAS = 1;

beforeAll(setupTestDatabase);
beforeEach(resetBookings);
afterAll(closeTestDatabase);

const statusesOf = (responses: Array<{ status: number }>) =>
  responses.map((res) => res.status).sort((a, b) => a - b);

describe('simultaneous conflicting bookings', () => {
  it('lets exactly one of eight overlapping requests through', async () => {
    // Every window overlaps 10:00-11:00, so at most one can be confirmed.
    const attempts = [
      ['10:00', '11:00'],
      ['10:00', '11:00'],
      ['10:15', '10:45'],
      ['09:00', '12:00'],
      ['10:30', '11:30'],
      ['09:30', '10:30'],
      ['10:45', '11:15'],
      ['08:00', '12:00'],
    ];

    const responses = await Promise.all(
      attempts.map(([start, end], index) =>
        request(app)
          .post('/api/bookings')
          .send({
            roomId: ATLAS,
            title: 'Race ' + index,
            // A distinct organizer per request keeps R9 out of this test.
            organizerEmail: 'racer' + index + '@example.com',
            attendees: 2,
            start: DAY + 'T' + start + ':00Z',
            end: DAY + 'T' + end + ':00Z',
          }),
      ),
    );

    const created = responses.filter((res) => res.status === 201);
    const rejected = responses.filter((res) => res.status === 409);

    expect(created).toHaveLength(1);
    expect(rejected).toHaveLength(attempts.length - 1);
    for (const res of rejected) {
      expect(res.body.error.code).toBe('BOOKING_CONFLICT');
    }

    const day = await request(app).get('/api/bookings?date=' + DAY).expect(200);
    expect(day.body.bookings).toHaveLength(1);
  });

  it('lets both of two back-to-back requests through', async () => {
    // The per-room lock serialises these two, but neither should be rejected:
    // serialising writers is not the same as refusing legal bookings.
    const responses = await Promise.all([
      request(app)
        .post('/api/bookings')
        .send({
          roomId: ATLAS,
          title: 'Earlier',
          organizerEmail: 'first@example.com',
          attendees: 2,
          start: DAY + 'T10:00:00Z',
          end: DAY + 'T11:00:00Z',
        }),
      request(app)
        .post('/api/bookings')
        .send({
          roomId: ATLAS,
          title: 'Later',
          organizerEmail: 'second@example.com',
          attendees: 2,
          start: DAY + 'T11:00:00Z',
          end: DAY + 'T12:00:00Z',
        }),
    ]);

    expect(statusesOf(responses)).toEqual([201, 201]);
  });
});

describe('simultaneous bookings by one organizer', () => {
  it('still stops at three per day (R9)', async () => {
    // Five different rooms, same slot, same organizer: no room conflicts, so
    // only the daily limit can hold the line.
    const responses = await Promise.all(
      [1, 2, 3, 4, 5].map((roomId) =>
        request(app)
          .post('/api/bookings')
          .send({
            roomId,
            title: 'Parallel ' + roomId,
            organizerEmail: 'busy@example.com',
            attendees: 2,
            start: DAY + 'T14:00:00Z',
            end: DAY + 'T15:00:00Z',
          }),
      ),
    );

    expect(responses.filter((res) => res.status === 201)).toHaveLength(3);

    const refused = responses.filter((res) => res.status === 409);
    expect(refused).toHaveLength(2);
    for (const res of refused) {
      expect(res.body.error.code).toBe('ORGANIZER_DAILY_LIMIT');
    }
  });
});
