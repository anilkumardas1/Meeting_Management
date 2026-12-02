import { Router } from 'express';
import { asInteger } from '../bookings/bookings.input.js';
import { atMinuteOfDay, parseMinutesOfDay, parseUtcDate } from '../domain/time.js';
import { ApiError } from '../http/errors.js';
import { route } from '../http/middleware.js';
import { findAvailableRooms, validateAvailabilityWindow } from './availability.service.js';

export const availabilityRouter = Router();

availabilityRouter.get(
  '/availability',
  route(async (req, res) => {
    const day = parseUtcDate(req.query.date);
    if (!day) {
      throw ApiError.validation('Query parameter "date" is required as YYYY-MM-DD (UTC).');
    }

    const startMinute = parseMinutesOfDay(req.query.start);
    const endMinute = parseMinutesOfDay(req.query.end);
    if (startMinute === null || endMinute === null) {
      throw ApiError.validation('Query parameters "start" and "end" are required as HH:mm (UTC).');
    }

    let minCapacity = 1;
    if (req.query.minCapacity !== undefined && req.query.minCapacity !== '') {
      const parsed = asInteger(req.query.minCapacity);
      if (parsed === null || parsed < 1) {
        throw ApiError.validation('Query parameter "minCapacity" must be an integer of at least 1.');
      }
      minCapacity = parsed;
    }

    const query = {
      start: atMinuteOfDay(day, startMinute),
      end: atMinuteOfDay(day, endMinute),
      minCapacity,
    };

    const failure = validateAvailabilityWindow(query);
    if (failure) throw ApiError.fromRuleFailure(failure);

    const rooms = await findAvailableRooms(query);
    res.json({
      window: { start: query.start.toISOString(), end: query.end.toISOString() },
      minCapacity,
      rooms,
    });
  }),
);
