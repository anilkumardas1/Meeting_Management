import type { RuleCode, RuleFailure } from '../domain/rules.js';

export type ErrorCode = RuleCode | 'VALIDATION_ERROR' | 'ROOM_NOT_FOUND' | 'BOOKING_NOT_FOUND' | 'INTERNAL_ERROR';

/**
 * Maps a failure to its HTTP status in one place, so a new rule cannot
 * accidentally be reported with the wrong code from one route and not another.
 * 400 = the request itself is wrong; 409 = the request is well-formed but the
 * current state of the system refuses it.
 */
const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  END_BEFORE_START: 400,
  NOT_ON_SLOT_BOUNDARY: 400,
  DURATION_OUT_OF_RANGE: 400,
  OUTSIDE_BUSINESS_HOURS: 400,
  SPANS_MULTIPLE_DAYS: 400,
  START_IN_PAST: 400,
  CAPACITY_EXCEEDED: 400,
  ROOM_NOT_FOUND: 404,
  BOOKING_NOT_FOUND: 404,
  BOOKING_CONFLICT: 409,
  BOOKING_ALREADY_STARTED: 409,
  ORGANIZER_DAILY_LIMIT: 409,
  INTERNAL_ERROR: 500,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = details;
  }

  /** Lifts a pure rule failure into the HTTP layer without the rules knowing about HTTP. */
  static fromRuleFailure(failure: RuleFailure): ApiError {
    return new ApiError(failure.code, failure.message, failure.details);
  }

  static validation(message: string, details?: Record<string, unknown>): ApiError {
    return new ApiError('VALIDATION_ERROR', message, details);
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}
