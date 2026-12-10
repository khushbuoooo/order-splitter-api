import { Writable } from 'node:stream';
import { pino } from 'pino';
import type { Express } from 'express';
import { loadConfig, type AppConfig } from '../config';
import { buildApplication } from '../container';
import type { Clock } from '../shared/lib/clock';
import type { Logger } from '../shared/lib/logger';

export const PARTNER_A_KEY = 'partner-a-key-0123456789';
export const PARTNER_B_KEY = 'partner-b-key-0123456789';

/** 2026-12-09 is a Wednesday; 15:00 UTC is 10:00 in New York, inside the session. */
export const WEDNESDAY_DURING_SESSION = new Date('2026-12-09T15:00:00.000Z');

export function testConfig(env: NodeJS.ProcessEnv = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    API_KEYS: `partner-a:${PARTNER_A_KEY},partner-b:${PARTNER_B_KEY}`,
    ...env,
  });
}

export const fixedClock = (now: Date): Clock => ({ now: () => now });

/** A logger whose JSON lines are collected for assertions. */
export function capturingLogger(): { logger: Logger; lines: () => Array<Record<string, unknown>> } {
  const chunks: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done): void {
      chunks.push(chunk.toString());
      done();
    },
  });
  const parse = (line: string): Record<string, unknown> => {
    const value: unknown = JSON.parse(line);
    return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
  };
  return {
    logger: pino({ level: 'info' }, sink),
    lines: () => chunks.join('').split('\n').filter(Boolean).map(parse),
  };
}

export function testApp(
  options: { env?: NodeJS.ProcessEnv; now?: Date; logger?: Logger } = {},
): Express {
  const config = testConfig(options.env);
  return buildApplication(config, options.logger ?? pino({ level: 'silent' }), {
    clock: fixedClock(options.now ?? WEDNESDAY_DURING_SESSION),
  });
}
