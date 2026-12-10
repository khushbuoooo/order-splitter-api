import { describe, expect, it } from 'vitest';
import { testConfig } from '../../test-support/test-app';
import { MarketCalendar } from './market-calendar';

const calendar = (env: NodeJS.ProcessEnv = {}) => new MarketCalendar(testConfig(env).market);
const next = (placedAt: string, env?: NodeJS.ProcessEnv) =>
  calendar(env).nextExecutionTime(new Date(placedAt)).toISOString();

describe('MarketCalendar (09:30-16:00 America/New_York, Mon-Fri)', () => {
  it('IONIXX-OS AC-4: executes immediately during a weekday session', () => {
    expect(next('2026-12-09T15:00:00.000Z')).toBe('2026-12-09T15:00:00.000Z');
  });

  it('IONIXX-OS X-5: before the open on a weekday, executes at that day\'s open', () => {
    expect(next('2026-12-09T12:00:00.000Z')).toBe('2026-12-09T14:30:00.000Z');
  });

  it('IONIXX-OS X-5: at the exact close, waits for the next session', () => {
    expect(next('2026-12-09T21:00:00.000Z')).toBe('2026-12-10T14:30:00.000Z');
  });

  it('IONIXX-OS AC-4: after Friday close, executes at Monday open', () => {
    expect(next('2026-12-11T21:30:00.000Z')).toBe('2026-12-14T14:30:00.000Z');
  });

  it('IONIXX-OS AC-4: on Saturday and Sunday, executes at Monday open', () => {
    expect(next('2026-12-12T15:00:00.000Z')).toBe('2026-12-14T14:30:00.000Z');
    expect(next('2026-12-13T23:59:00.000Z')).toBe('2026-12-14T14:30:00.000Z');
  });

  it('IONIXX-OS X-5: uses the market time zone, not UTC (Friday 23:00 NY is Saturday in UTC)', () => {
    expect(next('2026-12-12T04:00:00.000Z')).toBe('2026-12-14T14:30:00.000Z');
  });

  it('IONIXX-OS X-5: follows daylight saving time (09:30 NY is 13:30 UTC in summer)', () => {
    expect(next('2026-07-08T12:00:00.000Z')).toBe('2026-07-08T13:30:00.000Z');
  });

  it('IONIXX-OS X-5: skips configured holidays', () => {
    const env = { MARKET_HOLIDAYS: '2026-12-25' };
    expect(next('2026-12-24T22:00:00.000Z', env)).toBe('2026-12-28T14:30:00.000Z');
    expect(next('2026-12-25T15:00:00.000Z', env)).toBe('2026-12-28T14:30:00.000Z');
  });

  it('IONIXX-OS X-5: honours configured hours, zone and trading days', () => {
    const env = {
      MARKET_TIMEZONE: 'Asia/Kolkata',
      MARKET_OPEN_TIME: '09:15',
      MARKET_CLOSE_TIME: '15:30',
      MARKET_TRADING_DAYS: '1,2,3,4,5,6',
    };
    expect(next('2026-12-12T02:00:00.000Z', env)).toBe('2026-12-12T03:45:00.000Z');
  });

  it('IONIXX-OS X-5: fails loudly when the configuration leaves no session within a year', () => {
    const holidays = Array.from({ length: 400 }, (_, day) =>
      new Date(Date.UTC(2026, 11, 9 + day)).toISOString().slice(0, 10),
    ).join(',');
    expect(() => calendar({ MARKET_HOLIDAYS: holidays }).nextExecutionTime(new Date('2026-12-09T15:00:00Z'))).toThrow(
      /No trading session/,
    );
  });
});
