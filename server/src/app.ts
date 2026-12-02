import cors from 'cors';
import express from 'express';
import { availabilityRouter } from './availability/availability.routes.js';
import { bookingsRouter } from './bookings/bookings.routes.js';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './http/middleware.js';
import { roomsRouter } from './rooms/rooms.routes.js';

export function createApp() {
  const app = express();

  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', roomsRouter);
  app.use('/api', bookingsRouter);
  app.use('/api', availabilityRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
