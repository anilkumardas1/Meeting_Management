import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ApiError } from './errors.js';

/** Express 4 does not forward rejected promises, so async handlers are wrapped. */
export function route(handler: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json(new ApiError('BOOKING_NOT_FOUND', 'Unknown route.').toJSON());
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ApiError) {
    res.status(err.status).json(err.toJSON());
    return;
  }

  // express.json() rejects malformed bodies before our handlers see them.
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json(ApiError.validation('Request body is not valid JSON.').toJSON());
    return;
  }

  console.error('Unhandled error', err);
  res
    .status(500)
    .json(new ApiError('INTERNAL_ERROR', 'Something went wrong handling the request.').toJSON());
}
