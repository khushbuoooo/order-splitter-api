import { pino, type Logger } from 'pino';
import type { AppConfig } from '../../config';

export type { Logger };

const REDACTED_PATHS = ['apiKey', '*.apiKey', 'headers["x-api-key"]', '*.headers["x-api-key"]'];

/** Builds the structured application logger; pretty output is for local development only. */
export function createLogger(options: AppConfig['log']): Logger {
  return pino({
    level: options.level,
    redact: REDACTED_PATHS,
    ...(options.pretty && {
      transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss.l' } },
    }),
  });
}
