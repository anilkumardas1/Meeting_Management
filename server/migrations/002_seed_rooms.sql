-- Rooms are read-only in this exercise, so the seed is idempotent and fixed-id:
-- re-running migrations must not duplicate rooms or renumber them.
INSERT INTO rooms (id, name, capacity, floor, amenities) VALUES
  (1, 'Atlas',    4,  1, '{monitor}'),
  (2, 'Borealis', 8,  1, '{projector,whiteboard}'),
  (3, 'Cascade',  12, 2, '{projector,video-conferencing}'),
  (4, 'Delta',    20, 3, '{projector,video-conferencing,whiteboard}'),
  (5, 'Ember',    2,  2, '{}')
ON CONFLICT (id) DO UPDATE
  SET name      = EXCLUDED.name,
      capacity  = EXCLUDED.capacity,
      floor     = EXCLUDED.floor,
      amenities = EXCLUDED.amenities;
