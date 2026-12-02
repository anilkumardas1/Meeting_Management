import { describe, expect, it } from 'vitest';
import { parseMinutesOfDay, parseUtcDate, parseUtcTimestamp } from '../src/domain/time.js';

describe('parseUtcTimestamp', () => {
  it('accepts an ISO 8601 UTC instant', () => {
    expect(parseUtcTimestamp('2030-05-14T10:00:00Z')?.toISOString()).toBe('2030-05-14T10:00:00.000Z');
  });

  it('accepts a timestamp without seconds', () => {
    expect(parseUtcTimestamp('2030-05-14T10:00Z')?.toISOString()).toBe('2030-05-14T10:00:00.000Z');
  });

  it('rejects an offset other than Z', () => {
    // Accepting "+05:30" and converting it would quietly break the UTC-only contract.
    expect(parseUtcTimestamp('2030-05-14T10:00:00+05:30')).toBeNull();
  });

  it('rejects a local timestamp with no zone', () => {
    expect(parseUtcTimestamp('2030-05-14T10:00:00')).toBeNull();
  });

  it('rejects a date that does not exist', () => {
    expect(parseUtcTimestamp('2030-02-30T10:00:00Z')).toBeNull();
    expect(parseUtcTimestamp('2030-13-01T10:00:00Z')).toBeNull();
  });

  it('accepts 29 February in a leap year and rejects it otherwise', () => {
    expect(parseUtcTimestamp('2032-02-29T10:00:00Z')).not.toBeNull();
    expect(parseUtcTimestamp('2030-02-29T10:00:00Z')).toBeNull();
  });

  it('rejects anything that is not a string', () => {
    expect(parseUtcTimestamp(1_747_000_000_000)).toBeNull();
    expect(parseUtcTimestamp(null)).toBeNull();
  });
});

describe('parseUtcDate', () => {
  it('reads a day as midnight UTC', () => {
    expect(parseUtcDate('2030-05-14')?.toISOString()).toBe('2030-05-14T00:00:00.000Z');
  });

  it('rejects a malformed day', () => {
    expect(parseUtcDate('14-05-2030')).toBeNull();
    expect(parseUtcDate('2030-5-4')).toBeNull();
  });
});

describe('parseMinutesOfDay', () => {
  it('reads HH:mm as minutes since midnight', () => {
    expect(parseMinutesOfDay('00:00')).toBe(0);
    expect(parseMinutesOfDay('10:30')).toBe(630);
    expect(parseMinutesOfDay('23:59')).toBe(1439);
  });

  it('rejects out-of-range and malformed values', () => {
    expect(parseMinutesOfDay('24:00')).toBeNull();
    expect(parseMinutesOfDay('10:60')).toBeNull();
    expect(parseMinutesOfDay('9:00')).toBeNull();
  });
});
