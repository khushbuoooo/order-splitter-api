import type { Decimal } from '../../shared/lib/decimal';

/** Amounts are in USD, to the cent. */
export const AMOUNT_DECIMAL_PLACES = 2;

/** The order sides the API accepts. */
export const ORDER_TYPES = ['BUY', 'SELL'] as const;

/** Whether the order buys or sells the portfolio. */
export type OrderType = (typeof ORDER_TYPES)[number];

/** Where a line's price came from. */
export const PRICE_SOURCES = { MARKET: 'MARKET', DEFAULT: 'DEFAULT' } as const;

/** MARKET when the partner supplied the price, DEFAULT when the API's fixed price was used. */
export type PriceSource = (typeof PRICE_SOURCES)[keyof typeof PRICE_SOURCES];

/** Lifecycle states of an order. */
export const ORDER_STATUSES = { SCHEDULED: 'SCHEDULED' } as const;

/** The state of an order. */
export type OrderStatus = (typeof ORDER_STATUSES)[keyof typeof ORDER_STATUSES];

/** One stock of a model portfolio and its share of the total, in percent. */
export interface Allocation {
  readonly symbol: string;
  readonly weight: Decimal;
  readonly marketPrice?: Decimal | undefined;
}

/** What a partner asks for: invest or divest an amount across a model portfolio. */
export interface OrderRequest {
  readonly orderType: OrderType;
  readonly totalAmount: Decimal;
  readonly allocations: ReadonlyArray<Allocation>;
}

/** The order to place for one stock of the portfolio. */
export interface OrderLine {
  readonly symbol: string;
  readonly weight: Decimal;
  readonly price: Decimal;
  readonly priceSource: PriceSource;
  readonly amount: Decimal;
  readonly quantity: Decimal;
}

/** A split portfolio order, owned by the partner that created it. */
export interface Order {
  readonly id: string;
  readonly partnerId: string;
  readonly orderType: OrderType;
  readonly status: OrderStatus;
  readonly totalAmount: Decimal;
  readonly lines: ReadonlyArray<OrderLine>;
  readonly executeAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly createdBy: string;
}
