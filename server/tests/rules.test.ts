import { describe, expect, it } from 'vitest';
import {
  checkCancellable,
  checkCapacity,
  checkNotInPast,
  checkOrganizerDailyLimit,
  checkWindow,
  findConflict,
  overlaps,
  type ExistingBooking,
} from '../src/domain/rules.js';

/** 2030 is comfortably in the future, which keeps R5 out of the way of the other rules. */
const at = (time: string) => new Date(`2030-05-14T${time}:00Z`);
const slot = (start: string, end: string) => ({ start: at(start), end: at(end) });

const atlasRoom = { id: 1, name: 'Atlas', capacity: 4 };

describe('R1 end after start', () => {
  it('rejects an end before the start', () => {
    expect(checkWindow(slot('11:00', '10:00'))?.code).toBe('END_BEFORE_START');
  });

  it('rejects a zero-length booking', () => {
    expect(checkWindow(slot('10:00', '10:00'))?.code).toBe('END_BEFORE_START');
  });
});

describe('R2 fifteen-minute boundaries', () => {
  it('accepts :00, :15, :30 and :45', () => {
    expect(checkWindow(slot('10:15', '10:45'))).toBeNull();
    expect(checkWindow(slot('10:30', '11:00'))).toBeNull();
  });

  it('rejects a start that is not on a boundary', () => {
    expect(checkWindow(slot('10:05', '11:00'))?.code).toBe('NOT_ON_SLOT_BOUNDARY');
  });

  it('rejects an end that is not on a boundary', () => {
    expect(checkWindow(slot('10:00', '10:50'))?.code).toBe('NOT_ON_SLOT_BOUNDARY');
  });

  it('rejects non-zero seconds', () => {
    const failure = checkWindow({
      start: new Date('2030-05-14T10:00:30Z'),
      end: new Date('2030-05-14T11:00:00Z'),
    });
    expect(failure?.code).toBe('NOT_ON_SLOT_BOUNDARY');
  });
});

describe('R3 duration between 15 minutes and 4 hours', () => {
  it('accepts the minimum', () => {
    expect(checkWindow(slot('10:00', '10:15'))).toBeNull();
  });

  it('accepts the maximum', () => {
    expect(checkWindow(slot('10:00', '14:00'))).toBeNull();
  });

  it('rejects longer than four hours', () => {
    expect(checkWindow(slot('09:00', '13:15'))?.code).toBe('DURATION_OUT_OF_RANGE');
  });
});

describe('R4 business hours and a single UTC day', () => {
  it('accepts a booking flush against both ends of the day', () => {
    expect(checkWindow(slot('08:00', '12:00'))).toBeNull();
    expect(checkWindow(slot('16:00', '20:00'))).toBeNull();
  });

  it('rejects a start before 08:00 UTC', () => {
    expect(checkWindow(slot('07:45', '09:00'))?.code).toBe('OUTSIDE_BUSINESS_HOURS');
  });

  it('rejects an end after 20:00 UTC', () => {
    expect(checkWindow(slot('19:00', '20:15'))?.code).toBe('OUTSIDE_BUSINESS_HOURS');
  });

  it('rejects a booking that crosses midnight UTC', () => {
    const failure = checkWindow({
      start: new Date('2030-05-14T23:00:00Z'),
      end: new Date('2030-05-15T01:00:00Z'),
    });
    expect(failure?.code).toBe('SPANS_MULTIPLE_DAYS');
  });
});

describe('R5 no booking in the past', () => {
  const now = new Date('2030-05-14T10:00:00Z');

  it('rejects a start before now', () => {
    expect(checkNotInPast(at('09:45'), now)?.code).toBe('START_IN_PAST');
  });

  it('accepts a start exactly now', () => {
    expect(checkNotInPast(at('10:00'), now)).toBeNull();
  });
});

describe('R6 attendees within room capacity', () => {
  it('accepts attendees equal to capacity', () => {
    expect(checkCapacity(4, atlasRoom)).toBeNull();
  });

  it('rejects attendees above capacity', () => {
    const failure = checkCapacity(5, atlasRoom);
    expect(failure?.code).toBe('CAPACITY_EXCEEDED');
    expect(failure?.details).toEqual({ roomCapacity: 4, attendees: 5 });
  });
});

describe('R7 overlap, using the reference cases', () => {
  // Atlas already holds a confirmed booking from 10:00 to 11:00.
  const existing: ExistingBooking[] = [
    { id: 17, roomId: 1, status: 'confirmed', ...slot('10:00', '11:00') },
  ];

  const cases: Array<[string, string, boolean, string]> = [
    ['09:00', '10:00', false, 'ends exactly when the existing one starts'],
    ['11:00', '12:00', false, 'starts exactly when the existing one ends'],
    ['09:30', '10:30', true, 'overlaps the start'],
    ['10:30', '11:30', true, 'overlaps the end'],
    ['10:15', '10:45', true, 'fully inside'],
    ['09:00', '12:00', true, 'fully contains'],
    ['10:00', '11:00', true, 'identical'],
  ];

  for (const [start, end, expected, reason] of cases) {
    it(`${start} to ${end} is ${expected ? 'rejected' : 'allowed'} (${reason})`, () => {
      expect(overlaps(slot(start, end), existing[0]!)).toBe(expected);
    });
  }

  it('reports which booking conflicts', () => {
    expect(findConflict(slot('10:15', '10:45'), existing)?.id).toBe(17);
  });

  it('ignores cancelled bookings', () => {
    const cancelled: ExistingBooking[] = [
      { id: 18, roomId: 1, status: 'cancelled', ...slot('10:00', '11:00') },
    ];
    expect(findConflict(slot('10:15', '10:45'), cancelled)).toBeNull();
  });

  it('does not look across rooms', () => {
    // Borealis is a different room, so the caller passes it no Atlas bookings.
    expect(findConflict(slot('10:00', '11:00'), [])).toBeNull();
  });
});

describe('R8 cancelling a booking that has started', () => {
  const now = new Date('2030-05-14T10:30:00Z');

  it('rejects a booking that is under way', () => {
    expect(checkCancellable(slot('10:00', '11:00'), now)?.code).toBe('BOOKING_ALREADY_STARTED');
  });

  it('rejects a booking that has finished', () => {
    expect(checkCancellable(slot('08:00', '09:00'), now)?.code).toBe('BOOKING_ALREADY_STARTED');
  });

  it('allows a booking that has not started', () => {
    expect(checkCancellable(slot('11:00', '12:00'), now)).toBeNull();
  });
});

describe('R9 three bookings per organizer per day', () => {
  it('allows the third booking', () => {
    expect(checkOrganizerDailyLimit(2, '2030-05-14')).toBeNull();
  });

  it('rejects the fourth booking', () => {
    const failure = checkOrganizerDailyLimit(3, '2030-05-14');
    expect(failure?.code).toBe('ORGANIZER_DAILY_LIMIT');
    expect(failure?.message).toContain('2030-05-14');
  });
});
