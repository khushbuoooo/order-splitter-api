import { HTTP_STATUS, type HttpStatus } from '../http/http-status';

/** Machine-readable error codes clients can branch on. */
export const ERROR_CODES = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  BAD_REQUEST: 'BAD_REQUEST',
  MALFORMED_JSON: 'MALFORMED_JSON',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  NOT_FOUND: 'NOT_FOUND',
  RATE_LIMITED: 'RATE_LIMITED',
  QUANTITY_BELOW_MINIMUM: 'QUANTITY_BELOW_MINIMUM',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

/** One of the error codes in ERROR_CODES. */
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/** Points at the input that caused an error. */
export interface ErrorDetail {
  readonly field: string;
  readonly message: string;
}

/** An error the API reports to the client with its own status and code. */
export class AppError extends Error {
  constructor(
    readonly status: HttpStatus,
    readonly code: ErrorCode,
    message: string,
    readonly details: readonly ErrorDetail[] = [],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** The request is well formed but its content breaks the API's rules. */
export class ValidationError extends AppError {
  constructor(details: readonly ErrorDetail[]) {
    super(HTTP_STATUS.UNPROCESSABLE_ENTITY, ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', details);
  }
}

/** A valid request that a business rule refuses. */
export class BusinessRuleError extends AppError {
  constructor(code: ErrorCode, message: string, details: readonly ErrorDetail[] = []) {
    super(HTTP_STATUS.UNPROCESSABLE_ENTITY, code, message, details);
  }
}

/** The requested resource does not exist for this caller. */
export class NotFoundError extends AppError {
  constructor(message: string) {
    super(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, message);
  }
}

/** The caller did not present valid credentials. */
export class UnauthorizedError extends AppError {
  constructor() {
    super(HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'A valid API key is required in the X-API-Key header');
  }
}
