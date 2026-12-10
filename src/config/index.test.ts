import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '.';

const API_KEYS = 'partner-a:abcdefghijklmnop';
const problems = (env: NodeJS.ProcessEnv): readonly string[] => {
  try {
    loadConfig({ API_KEYS, ...env });
  } catch (error) {
    if (error instanceof ConfigError) {
      return error.problems;
    }
    throw error;
  }
  return [];
};

describe('loadConfig', () => {
  it('IONIXX-OS AC-6: quantity decimal places default to 3 and can be raised to 7', () => {
    expect(loadConfig({ API_KEYS }).orders.quantityDecimalPlaces).toBe(3);
    expect(loadConfig({ API_KEYS, QUANTITY_DECIMAL_PLACES: '7' }).orders.quantityDecimalPlaces).toBe(7);
  });

  it('IONIXX-OS AC-7: the default stock price is $100 and configurable', () => {
    expect(loadConfig({ API_KEYS }).orders.defaultStockPrice).toBe('100');
    expect(loadConfig({ API_KEYS, DEFAULT_STOCK_PRICE: '42.5' }).orders.defaultStockPrice).toBe('42.5');
  });

  it('IONIXX-OS X-5: the market defaults to 09:30-16:00 New York, Monday to Friday', () => {
    expect(loadConfig({ API_KEYS }).market).toEqual({
      timezone: 'America/New_York',
      open: { hour: 9, minute: 30 },
      close: { hour: 16, minute: 0 },
      tradingWeekdays: [1, 2, 3, 4, 5],
      holidays: [],
    });
  });

  it('IONIXX-OS S-5: parses partner API keys and treats empty variables as unset', () => {
    const config = loadConfig({ API_KEYS: 'a1:abcdefghijklmnop, b2:qrstuvwxyz012345', PORT: '' });
    expect(config.auth.credentials).toEqual([
      { partnerId: 'a1', apiKey: 'abcdefghijklmnop' },
      { partnerId: 'b2', apiKey: 'qrstuvwxyz012345' },
    ]);
    expect(config.port).toBe(3000);
  });

  it('IONIXX-OS S-5: refuses to start without API keys, with short, duplicate or malformed keys', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(problems({ API_KEYS: 'a1:short' })).toHaveLength(1);
    expect(problems({ API_KEYS: 'a:abcdefghijklmnop' })).toEqual([
      'API_KEYS.0.partnerId: partner id must be 2-50 lowercase letters, digits or dashes',
    ]);
    expect(problems({ API_KEYS: 'no-separator-here-at-all' })).toHaveLength(1);
    expect(problems({ API_KEYS: 'a1:abcdefghijklmnop,b2:abcdefghijklmnop' })).toHaveLength(1);
  });

  it('IONIXX-OS S-12: rejects invalid settings, naming the variable but never its value', () => {
    const found = problems({
      QUANTITY_DECIMAL_PLACES: '11',
      DEFAULT_STOCK_PRICE: '0',
      MARKET_TIMEZONE: 'Mars/Olympus',
      MARKET_OPEN_TIME: '25:00',
      MARKET_TRADING_DAYS: '0,8',
      MARKET_HOLIDAYS: '2026-02-30',
    });
    expect(found.map((problem) => problem.split(':')[0])).toEqual(
      expect.arrayContaining([
        'QUANTITY_DECIMAL_PLACES',
        'DEFAULT_STOCK_PRICE',
        'MARKET_TIMEZONE',
        'MARKET_OPEN_TIME',
        expect.stringMatching(/^MARKET_TRADING_DAYS/) as unknown,
        expect.stringMatching(/^MARKET_HOLIDAYS/) as unknown,
      ]),
    );
    expect(problems({ API_KEYS: 'a1:supersecretvalue123', PORT: 'x' }).join()).not.toContain('supersecretvalue123');
  });

  it('IONIXX-OS X-5: requires the market to open before it closes', () => {
    expect(problems({ MARKET_OPEN_TIME: '16:00', MARKET_CLOSE_TIME: '09:30' })).toEqual([
      'MARKET_OPEN_TIME: must be before MARKET_CLOSE_TIME',
    ]);
  });
});
