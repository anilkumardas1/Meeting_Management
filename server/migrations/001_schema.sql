-- btree_gist lets a GiST exclusion constraint mix an equality column (room_id)
-- with a range column (the booking window).
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS rooms (
  id        integer PRIMARY KEY,
  name      text    NOT NULL UNIQUE,
  capacity  integer NOT NULL CHECK (capacity > 0),
  floor     integer NOT NULL,
  amenities text[]  NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS bookings (
  id              bigserial   PRIMARY KEY,
  room_id         integer     NOT NULL REFERENCES rooms (id),
  title           text        NOT NULL,
  organizer_email text        NOT NULL,
  attendees       integer     NOT NULL CHECK (attendees >= 1),
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  status          text        NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  cancelled_at    timestamptz,

  CONSTRAINT bookings_end_after_start CHECK (ends_at > starts_at),

  -- R7 as a database invariant. '[)' makes the range half-open, which is exactly
  -- what "back-to-back bookings are allowed" means: 10:00-11:00 and 11:00-12:00
  -- do not overlap. Cancelled rows are excluded by the WHERE clause.
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status = 'confirmed')
);

-- Day view and availability both filter by room + window.
CREATE INDEX IF NOT EXISTS bookings_room_window_idx
  ON bookings (room_id, starts_at, ends_at)
  WHERE status = 'confirmed';

-- R9 counts an organizer's confirmed bookings for one UTC day.
CREATE INDEX IF NOT EXISTS bookings_organizer_day_idx
  ON bookings (lower(organizer_email), (starts_at AT TIME ZONE 'UTC'))
  WHERE status = 'confirmed';
