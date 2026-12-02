import { Router } from 'express';
import { parseUtcDate } from '../domain/time.js';
import { ApiError } from '../http/errors.js';
import { route } from '../http/middleware.js';
import { asInteger, parseCreateBookingInput } from './bookings.input.js';
import { cancelBooking, createBooking, listBookingsForDay } from './bookings.service.js';
import { toBookingView } from './bookings.view.js';

export const bookingsRouter = Router();

bookingsRouter.get(
  '/bookings',
  route(async (req, res) => {
    const day = parseUtcDate(req.query.date);
    if (!day) {
      throw ApiError.validation('Query parameter "date" is required as YYYY-MM-DD (UTC).');
    }

    let roomId: number | null = null;
    if (req.query.roomId !== undefined && req.query.roomId !== '') {
      roomId = asInteger(req.query.roomId);
      if (roomId === null || roomId <= 0) {
        throw ApiError.validation('Query parameter "roomId" must be a positive integer.');
      }
    }

    const bookings = await listBookingsForDay(day, roomId);
    res.json({ bookings: bookings.map(toBookingView) });
  }),
);

bookingsRouter.post(
  '/bookings',
  route(async (req, res) => {
    const input = parseCreateBookingInput(req.body);
    const booking = await createBooking(input, new Date());
    res.status(201).json({ booking: toBookingView(booking) });
  }),
);

bookingsRouter.delete(
  '/bookings/:id',
  route(async (req, res) => {
    const id = asInteger(req.params.id);
    if (id === null || id <= 0) {
      throw new ApiError('BOOKING_NOT_FOUND', `No booking with id ${req.params.id}.`);
    }

    // 200 with the updated booking rather than 204: the UI can update its state
    // from the response instead of refetching the whole day.
    const booking = await cancelBooking(id, new Date());
    res.json({ booking: toBookingView(booking) });
  }),
);
