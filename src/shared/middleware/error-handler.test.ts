import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { capturingLogger } from '../../test-support/test-app';
import { createLogger } from '../lib/logger';
import { createErrorHandler } from './error-handler';
import { createRequestTimer } from './request-timer';

const failingApp = (error: unknown) => {
  const { logger, lines } = capturingLogger();
  const app = express();
  app.use(createRequestTimer(logger));
  app.use(express.json());
  app.get('/boom', () => {
    throw error;
  });
  app.post('/echo', (_req, res) => {
    res.sendStatus(204);
  });
  app.use(createErrorHandler(logger));
  return { app, lines };
};

describe('error handler', () => {
  it('IONIXX-OS S-4: hides unexpected errors behind a 500 in the error shape and logs them once', async () => {
    const { app, lines } = failingApp(new Error('database password is hunter2'));
    const response = await request(app).get('/boom');
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        requestId: response.headers['x-request-id'],
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
    expect(lines().filter((line) => line.msg === 'Unhandled error')).toHaveLength(1);
  });

  it('IONIXX-OS S-4: treats thrown non-Error values as internal errors', async () => {
    const { app } = failingApp('plain string');
    expect((await request(app).get('/boom')).status).toBe(500);
  });

  it('IONIXX-OS S-4: answers an unsupported charset with 415', async () => {
    const { app } = failingApp(undefined);
    const response = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json; charset=klingon')
      .send('{}');
    expect(response.status).toBe(415);
  });

  it('IONIXX-OS S-2: builds the console logger at the configured level', () => {
    expect(createLogger({ level: 'warn', pretty: false }).level).toBe('warn');
  });
});
