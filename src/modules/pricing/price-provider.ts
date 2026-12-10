import type { Decimal } from '../../shared/lib/decimal';

/** Source of a stock's price when the partner does not supply a market price. */
export interface PriceProvider {
  getPrice(symbol: string): Promise<Decimal>;
}

/** Prices every stock at one configured fixed price. */
export class FixedPriceProvider implements PriceProvider {
  constructor(private readonly price: Decimal) {}

  getPrice(_symbol: string): Promise<Decimal> {
    return Promise.resolve(this.price);
  }
}
