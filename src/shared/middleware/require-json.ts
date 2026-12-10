import type { RequestHandler } from 'express';
import { AppError, ERROR_CODES } from '../errors/app-error';
import { HTTP_STATUS } from '../http/http-status';

const JSON_CONTENT_TYPE = 'application/json';

/** Rejects request bodies that are not JSON with 415. */
export const requireJson: RequestHandler = (req, _res, next) => {
  if (req.is(JSON_CONTENT_TYPE) === JSON_CONTENT_TYPE) {
    next();
    return;
  }
  next(
    new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
      `Content-Type must be ${JSON_CONTENT_TYPE}`,
    ),
  );
};
