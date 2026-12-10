import type { RequestHandler } from 'express';
import { NotFoundError } from '../errors/app-error';

/** Answers any unmatched route with 404 in the API's error shape. */
export const notFound: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} does not exist`));
};
