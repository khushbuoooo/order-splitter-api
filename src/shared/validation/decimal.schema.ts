import { z } from 'zod';
import { Decimal } from '../lib/decimal';

const PLAIN_DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

/** Bounds a positive decimal input must respect. */
export interface DecimalBounds {
  readonly max: string;
  readonly maxDecimalPlaces: number;
}

function boundsViolation(value: Decimal, { max, maxDecimalPlaces }: DecimalBounds): string | undefined {
  if (value.lte(0)) {
    return 'must be greater than 0';
  }
  if (value.gt(max)) {
    return `must not exceed ${max}`;
  }
  if (value.decimalPlaces() > maxDecimalPlaces) {
    return `must have at most ${String(maxDecimalPlaces)} decimal places`;
  }
  return undefined;
}

/** Accepts a JSON number or a plain decimal string (e.g. "100.25") and yields a positive Decimal within bounds. */
export function positiveDecimal(bounds: DecimalBounds): z.ZodType<Decimal, number | string> {
  return z
    .union([z.number(), z.string().regex(PLAIN_DECIMAL_PATTERN, 'must be a plain decimal such as "100.25"')])
    .transform((input, ctx) => {
      const value = new Decimal(input);
      const violation = boundsViolation(value, bounds);
      if (violation !== undefined) {
        ctx.addIssue({ code: 'custom', message: violation, continue: false });
        return z.NEVER;
      }
      return value;
    });
}
