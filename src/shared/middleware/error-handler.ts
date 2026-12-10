import type { ErrorRequestHandler } from 'express';
import { AppError, ERROR_CODES } from '../errors/app-error';
import { HTTP_STATUS } from '../http/http-status';
import type { Logger } from '../lib/logger';

const BODY_PARSER_ERRORS: Readonly<Record<string, () => AppError>> = {
  'entity.parse.failed': () =>
    new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.MALFORMED_JSON, 'Request body is not valid JSON'),
  'entity.too.large': () =>
    new AppError(HTTP_STATUS.PAYLOAD_TOO_LARGE, ERROR_CODES.PAYLOAD_TOO_LARGE, 'Request body is too large'),
  'charset.unsupported': () =>
    new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ERROR_CODES.UNSUPPORTED_MEDIA_TYPE, 'Unsupported charset'),
  'encoding.unsupported': () =>
    new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ERROR_CODES.UNSUPPORTED_MEDIA_TYPE, 'Unsupported encoding'),
};

const badRequest = (): AppError =>
  new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.BAD_REQUEST, 'The request could not be understood');

const isClientError = (error: Error): boolean =>
  'status' in error &&
  typeof error.status === 'number' &&
  error.status >= HTTP_STATUS.BAD_REQUEST &&
  error.status < HTTP_STATUS.INTERNAL_SERVER_ERROR;

const internalError = (): AppError =>
  new AppError(HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_ERROR, 'An unexpected error occurred');

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (!(error instanceof Error)) {
    return internalError();
  }
  const parserError = 'type' in error && typeof error.type === 'string' ? BODY_PARSER_ERRORS[error.type] : undefined;
  if (parserError !== undefined) {
    return parserError();
  }
  return isClientError(error) ? badRequest() : internalError();
}

/** The single error middleware: maps every error to the API's error shape and logs server faults once. */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
    const appError = toAppError(error);
    const { requestId } = res.locals;
    if (appError.status >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
      logger.error({ err: error, requestId }, 'Unhandled error');
    }
    res.status(appError.status).json({
      error: {
        code: appError.code,
        message: appError.message,
        ...(appError.details.length > 0 && { details: appError.details }),
        ...(requestId !== undefined && { requestId }),
      },
    });
  };
}
