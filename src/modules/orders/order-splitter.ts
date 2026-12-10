import { BusinessRuleError, ERROR_CODES } from '../../shared/errors/app-error';
import { Decimal } from '../../shared/lib/decimal';
import type { PriceProvider } from '../pricing';
import { allocateByWeight } from './allocate-by-weight';
import { AMOUNT_DECIMAL_PLACES, PRICE_SOURCES, type Allocation, type OrderLine } from './order.types';

/** Settings that shape how an amount becomes share quantities. */
export interface OrderSplitterOptions {
  readonly quantityDecimalPlaces: number;
}

/** Splits a total amount across a model portfolio into per-stock amounts and share quantities. */
export class OrderSplitter {
  constructor(
    private readonly prices: PriceProvider,
    private readonly options: OrderSplitterOptions,
  ) {}

  /** One line per allocation; quantities are rounded down so no line exceeds its amount. */
  async split(totalAmount: Decimal, allocations: ReadonlyArray<Allocation>): Promise<OrderLine[]> {
    const shares = allocateByWeight(totalAmount, allocations, AMOUNT_DECIMAL_PLACES);
    const lines = await Promise.all(shares.map(async ({ item, amount }) => this.toLine(item, amount)));
    const tooSmall = lines.filter((line) => line.quantity.isZero());
    if (tooSmall.length > 0) {
      throw new BusinessRuleError(
        ERROR_CODES.QUANTITY_BELOW_MINIMUM,
        'The amount allocated to some stocks buys less than the smallest tradable quantity',
        tooSmall.map((line) => ({
          field: line.symbol,
          message: `$${line.amount.toFixed(AMOUNT_DECIMAL_PLACES)} at $${line.price.toFixed()} is below ${this.minimumQuantity()} shares`,
        })),
      );
    }
    return lines;
  }

  private async toLine(allocation: Allocation, amount: Decimal): Promise<OrderLine> {
    const { symbol, weight, marketPrice } = allocation;
    const price = marketPrice ?? (await this.prices.getPrice(symbol));
    return {
      symbol,
      weight,
      price,
      priceSource: marketPrice === undefined ? PRICE_SOURCES.DEFAULT : PRICE_SOURCES.MARKET,
      amount,
      quantity: amount.dividedBy(price).toDecimalPlaces(this.options.quantityDecimalPlaces, Decimal.ROUND_DOWN),
    };
  }

  private minimumQuantity(): string {
    return new Decimal(10).pow(-this.options.quantityDecimalPlaces).toFixed();
  }
}
