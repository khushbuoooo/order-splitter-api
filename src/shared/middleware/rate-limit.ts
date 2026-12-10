import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import type { AppConfig } from '../../config';
import { AppError, ERROR_CODES } from '../errors/app-error';
import { HTTP_STATUS } from '../http/http-status';

/** Limits each client IP to a fixed number of requests per window, answering 429 in the API's error shape. */
export function createRateLimiter({ windowMs, maxRequests }: AppConfig['http']['rateLimit']): RequestHandler {
  return rateLimit({
    windowMs,
    limit: maxRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(HTTP_STATUS.TOO_MANY_REQUESTS, ERROR_CODES.RATE_LIMITED, 'Too many requests, retry later'));
    },
  });
}
