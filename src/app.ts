import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config';
import type { ApiKeyAuthenticator } from './shared/auth/api-key-authenticator';
import type { Logger } from './shared/lib/logger';
import { createAuthenticate } from './shared/middleware/authenticate';
import { createErrorHandler } from './shared/middleware/error-handler';
import { notFound } from './shared/middleware/not-found';
import { createRateLimiter } from './shared/middleware/rate-limit';
import { createRequestTimer } from './shared/middleware/request-timer';

/** Version prefix of every API route. */
export const API_PREFIX = '/api/v1';
/** Path of the orders collection. */
export const ORDERS_PATH = `${API_PREFIX}/orders`;
const HEALTH_PATH = '/health';
/** Where the interactive API documentation is served. */
export const DOCS_PATH = '/api-docs';
const JSON_BODY_LIMIT = '100kb';

/** What the HTTP layer needs from the composition root. */
export interface AppDependencies {
  readonly http: AppConfig['http'];
  readonly docsRouter: Router;
  readonly logger: Logger;
  readonly authenticator: ApiKeyAuthenticator;
  readonly ordersRouter: Router;
}

/** Builds the Express app: timing, security headers, public health and docs, then rate limit, auth, body parsing, routes, 404, errors. */
export function createApp({ http, logger, authenticator, ordersRouter, docsRouter }: AppDependencies): Express {
  const app = express();
  app.set('trust proxy', http.trustProxyHops);
  app.use(createRequestTimer(logger));
  app.use(helmet());
  app.get(HEALTH_PATH, (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use(DOCS_PATH, docsRouter);
  app.use(
    API_PREFIX,
    createRateLimiter(http.rateLimit),
    createAuthenticate(authenticator),
    express.json({ limit: JSON_BODY_LIMIT }),
  );
  app.use(ORDERS_PATH, ordersRouter);
  app.use(notFound);
  app.use(createErrorHandler(logger));
  return app;
}
