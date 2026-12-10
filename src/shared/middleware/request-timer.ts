import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Logger } from '../lib/logger';

const NANOSECONDS_PER_MILLISECOND = 1_000_000;
const DURATION_DECIMALS = 3;
const REQUEST_ID_HEADER = 'X-Request-Id';

/** Tags each request with an id and logs its method, path, status and response time in milliseconds. */
export function createRequestTimer(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / NANOSECONDS_PER_MILLISECOND;
      const duration = durationMs.toFixed(DURATION_DECIMALS);
      logger.info(
        { requestId, method: req.method, path: req.originalUrl, status: res.statusCode, durationMs: Number(duration) },
        `${req.method} ${req.originalUrl} ${String(res.statusCode)} ${duration} ms`,
      );
    });
    next();
  };
}
