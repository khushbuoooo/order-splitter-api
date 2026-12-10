import type { RequestHandler, Response } from 'express';
import type { ApiKeyAuthenticator } from '../auth/api-key-authenticator';
import { UnauthorizedError } from '../errors/app-error';

/** Header carrying the partner's API key. */
export const API_KEY_HEADER = 'X-API-Key';

/** Rejects requests without a known API key and records the caller's partner id. */
export function createAuthenticate(authenticator: ApiKeyAuthenticator): RequestHandler {
  return (req, res, next) => {
    const apiKey = req.get(API_KEY_HEADER);
    const partnerId = apiKey === undefined ? undefined : authenticator.identify(apiKey);
    if (partnerId === undefined) {
      next(new UnauthorizedError());
      return;
    }
    res.locals.partnerId = partnerId;
    next();
  };
}

/** The partner authenticated for this request. */
export function authenticatedPartnerId(res: Response): string {
  const { partnerId } = res.locals;
  if (partnerId === undefined) {
    throw new UnauthorizedError();
  }
  return partnerId;
}
