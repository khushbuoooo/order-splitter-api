import { Decimal as BaseDecimal } from 'decimal.js';

// Quantities can reach 1e13 with 10 decimals (largest amount / smallest price), beyond the default 20 digits.
const SIGNIFICANT_DIGITS = 40;

/** Arbitrary-precision decimal used for every amount, price, weight and quantity. */
export const Decimal = BaseDecimal.clone({ precision: SIGNIFICANT_DIGITS, rounding: BaseDecimal.ROUND_HALF_UP });

/** An arbitrary-precision decimal value. */
export type Decimal = BaseDecimal;
