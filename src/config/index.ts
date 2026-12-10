import { existsSync } from 'node:fs';
import { DateTime, IANAZone } from 'luxon';
import { z } from 'zod';
import type { TimeOfDay } from '../shared/lib/time-of-day';

const ENV_FILE = '.env';
const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_DATE_FORMAT = 'yyyy-MM-dd';
const POSITIVE_DECIMAL_PATTERN = /^(?!0+(\.0+)?$)\d+(\.\d+)?$/;
const CREDENTIAL_PATTERN = /^[^:]+:.+$/;
const PARTNER_ID_PATTERN =/^[a-z0-9][a-z0-9-]{1,49}$/;
const MIN_API_KEY_LENGTH = 16;
const MAX_PORT = 65_535;
const MAX_PROXY_HOPS = 10;
const MAX_QUANTITY_DECIMAL_PLACES = 10;
const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const NODE_ENVS = ['development', 'production', 'test'] as const;

/** An API key and the partner it authenticates. */
export interface PartnerCredential {
  readonly partnerId: string;
  readonly apiKey: string;
}

/** The application's validated configuration. */
export interface AppConfig {
  readonly nodeEnv: (typeof NODE_ENVS)[number];
  readonly port: number;
  readonly log: { readonly level: (typeof LOG_LEVELS)[number]; readonly pretty: boolean };
  readonly http: {
    readonly trustProxyHops: number;
    readonly rateLimit: { readonly windowMs: number; readonly maxRequests: number };
  };
  readonly auth: { readonly credentials: ReadonlyArray<PartnerCredential> };
  readonly orders: {
    readonly quantityDecimalPlaces: number;
    readonly defaultStockPrice: string;
    readonly maxOrdersPerPartner: number;
  };
  readonly market: {
    readonly timezone: string;
    readonly open: TimeOfDay;
    readonly close: TimeOfDay;
    readonly tradingWeekdays: ReadonlyArray<number>;
    readonly holidays: ReadonlyArray<string>;
  };
}

const splitList = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

const timeOfDay = z
  .string()
  .regex(TIME_OF_DAY_PATTERN, 'must be HH:mm (24h)')
  .transform((value): TimeOfDay => {
    const [hour, minute] = value.split(':').map(Number);
    return { hour: hour ?? 0, minute: minute ?? 0 };
  });

const credential = z
  .string()
  .regex(CREDENTIAL_PATTERN, 'each entry must be partnerId:apiKey')
  .transform((entry) => {
    const separator = entry.indexOf(':');
    return { partnerId: entry.slice(0, separator), apiKey: entry.slice(separator + 1) };
  })
  .pipe(
    z.object({
      partnerId: z.string().regex(PARTNER_ID_PATTERN, 'partner id must be 2-50 lowercase letters, digits or dashes'),
      apiKey: z.string().min(MIN_API_KEY_LENGTH, `API keys need at least ${String(MIN_API_KEY_LENGTH)} characters`),
    }),
  );

const credentials = z
  .string()
  .transform(splitList)
  .pipe(z.array(credential).min(1, 'at least one partnerId:apiKey pair is required'))
  .refine((list) => new Set(list.map((item) => item.apiKey)).size === list.length, 'API keys must be unique');

const tradingWeekdays = z
  .string()
  .transform((value) => splitList(value).map(Number))
  .pipe(z.array(z.literal(ISO_WEEKDAYS)).min(1, 'at least one trading weekday (1=Mon … 7=Sun) is required'));

const holidays = z
  .string()
  .transform(splitList)
  .pipe(
    z.array(
      z.string().refine((value) => DateTime.fromFormat(value, ISO_DATE_FORMAT).isValid, 'holidays must be YYYY-MM-DD'),
    ),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(NODE_ENVS).default('development'),
    PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(3000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    LOG_PRETTY: z.enum(['true', 'false']).default('false'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(MAX_PROXY_HOPS).default(0),
    API_KEYS: credentials,
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
    QUANTITY_DECIMAL_PLACES: z.coerce.number().int().min(0).max(MAX_QUANTITY_DECIMAL_PLACES).default(3),
    DEFAULT_STOCK_PRICE: z.string().regex(POSITIVE_DECIMAL_PATTERN, 'must be a positive decimal').default('100'),
    MAX_ORDERS_PER_PARTNER: z.coerce.number().int().positive().default(10_000),
    MARKET_TIMEZONE: z
      .string()
      .refine((zone) => IANAZone.isValidZone(zone), 'must be an IANA time zone')
      .default('America/New_York'),
    MARKET_OPEN_TIME: timeOfDay.default({ hour: 9, minute: 30 }),
    MARKET_CLOSE_TIME: timeOfDay.default({ hour: 16, minute: 0 }),
    MARKET_TRADING_DAYS: tradingWeekdays.default([1, 2, 3, 4, 5]),
    MARKET_HOLIDAYS: holidays.default([]),
  })
  .refine(
    (env) =>
      env.MARKET_OPEN_TIME.hour * 60 + env.MARKET_OPEN_TIME.minute <
      env.MARKET_CLOSE_TIME.hour * 60 + env.MARKET_CLOSE_TIME.minute,
    { error: 'must be before MARKET_CLOSE_TIME', path: ['MARKET_OPEN_TIME'] },
  );

type Env = z.output<typeof envSchema>;

const toAppConfig = (env: Env): AppConfig => ({
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  log: { level: env.LOG_LEVEL, pretty: env.LOG_PRETTY === 'true' },
  http: {
    trustProxyHops: env.TRUST_PROXY_HOPS,
    rateLimit: { windowMs: env.RATE_LIMIT_WINDOW_MS, maxRequests: env.RATE_LIMIT_MAX_REQUESTS },
  },
  auth: { credentials: env.API_KEYS },
  orders: {
    quantityDecimalPlaces: env.QUANTITY_DECIMAL_PLACES,
    defaultStockPrice: env.DEFAULT_STOCK_PRICE,
    maxOrdersPerPartner: env.MAX_ORDERS_PER_PARTNER,
  },
  market: {
    timezone: env.MARKET_TIMEZONE,
    open: env.MARKET_OPEN_TIME,
    close: env.MARKET_CLOSE_TIME,
    tradingWeekdays: env.MARKET_TRADING_DAYS,
    holidays: env.MARKET_HOLIDAYS,
  },
});

/** Raised when the environment does not describe a runnable configuration. */
export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid configuration:\n  ${problems.join('\n  ')}`);
    this.name = 'ConfigError';
  }
}

/** Parses and validates the configuration; error messages name variables, never their values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined && value !== ''));
  const result = envSchema.safeParse(present);
  if (!result.success) {
    throw new ConfigError(result.error.issues.map((issue) => `${issue.path.map(String).join('.')}: ${issue.message}`));
  }
  return toAppConfig(result.data);
}

/** Loads variables from a local .env file into the process environment, when one exists. */
export function loadEnvFile(path: string = ENV_FILE): void {
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}
