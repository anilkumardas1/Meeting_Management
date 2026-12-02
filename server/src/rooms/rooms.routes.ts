import { Router } from 'express';
import { route } from '../http/middleware.js';
import { listRooms } from './rooms.repo.js';

export const roomsRouter = Router();

roomsRouter.get(
  '/rooms',
  route(async (_req, res) => {
    res.json({ rooms: await listRooms() });
  }),
);
