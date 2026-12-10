import { z } from 'zod';
import { Decimal } from '../../shared/lib/decimal';
import { PAGE_SIZE } from '../../shared/lib/pagination';
import { positiveDecimal } from '../../shared/validation/decimal.schema';
import { AMOUNT_DECIMAL_PLACES, ORDER_TYPES } from './order.types';

/** Limits on what one order request may contain. */
export const ORDER_LIMITS = {
  MAX_TOTAL_AMOUNT: '1000000000',
  MAX_PRICE: '1000000',
  PRICE_DECIMAL_PLACES: 4,
  WEIGHT_DECIMAL_PLACES: 4,
  TOTAL_WEIGHT: '100',
  MAX_ALLOCATIONS: 100,
} as const;

const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;

const allocationSchema = z.strictObject({
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(SYMBOL_PATTERN, 'must be a ticker: a letter followed by up to 9 letters, digits, "." or "-"')
    .meta({ description: 'Ticker; trimmed and upper-cased before validation', example: 'AAPL' }),
  weight: positiveDecimal({
    max: ORDER_LIMITS.TOTAL_WEIGHT,
    maxDecimalPlaces: ORDER_LIMITS.WEIGHT_DECIMAL_PLACES,
  }).meta({ description: 'Share of the portfolio in percent (> 0, up to 4 decimals)', example: 60 }),
  marketPrice: positiveDecimal({ max: ORDER_LIMITS.MAX_PRICE, maxDecimalPlaces: ORDER_LIMITS.PRICE_DECIMAL_PLACES })
    .meta({ description: 'Optional price per share; overrides the default price for this stock', example: '187.25' })
    .optional(),
});

type AllocationInput = z.output<typeof allocationSchema>;

function checkPortfolio(allocations: AllocationInput[], ctx: z.core.$RefinementCtx<AllocationInput[]>): void {
  const seen = new Set<string>();
  allocations.forEach(({ symbol }, index) => {
    if (seen.has(symbol)) {
      ctx.addIssue({ code: 'custom', path: [index, 'symbol'], message: `${symbol} appears more than once` });
    }
    seen.add(symbol);
  });
  const totalWeight = Decimal.sum(...allocations.map((allocation) => allocation.weight));
  if (!totalWeight.eq(ORDER_LIMITS.TOTAL_WEIGHT)) {
    ctx.addIssue({
      code: 'custom',
      message: `weights must add up to ${ORDER_LIMITS.TOTAL_WEIGHT}, received ${totalWeight.toFixed()}`,
    });
  }
}

/** Body of POST /orders. */
export const createOrderSchema = z.strictObject({
  orderType: z.enum(ORDER_TYPES).meta({ description: 'BUY to invest, SELL to divest' }),
  totalAmount: positiveDecimal({ max: ORDER_LIMITS.MAX_TOTAL_AMOUNT, maxDecimalPlaces: AMOUNT_DECIMAL_PLACES }).meta({
    description: 'USD to split across the portfolio (> 0, at most 2 decimals); a JSON number or a decimal string',
    example: 100,
  }),
  portfolio: z.strictObject({
    allocations: z
      .array(allocationSchema)
      .min(1, { abort: true })
      .max(ORDER_LIMITS.MAX_ALLOCATIONS, { abort: true })
      .superRefine(checkPortfolio)
      .meta({ description: '1-100 stocks with unique symbols; weights must add up to exactly 100' }),
  }),
});

/** Query of GET /orders; a limit above the maximum is clamped to it. */
export const listOrdersQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1).meta({ description: 'Page number, from 1' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .default(PAGE_SIZE.DEFAULT)
    .transform((limit) => Math.min(limit, PAGE_SIZE.MAX))
    .meta({ description: `Orders per page; default ${String(PAGE_SIZE.DEFAULT)}, values above ${String(PAGE_SIZE.MAX)} are clamped` }),
  orderType: z.enum(ORDER_TYPES).optional().meta({ description: 'Only BUY or only SELL orders' }),
});

/** Path parameters of GET /orders/:id. */
export const orderIdParamsSchema = z.strictObject({ id: z.uuid() });
