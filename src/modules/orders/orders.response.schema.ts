import { z } from 'zod';
import { pageMetaSchema } from '../../shared/http/response.schema';
import { ORDER_STATUSES, ORDER_TYPES, PRICE_SOURCES } from './order.types';

const decimalString = (description: string, example: string) =>
  z.string().meta({ description: `${description} (decimal string)`, example });

/** One line of an order as returned by the API. */
export const orderLineResponseSchema = z.strictObject({
  symbol: z.string().meta({ example: 'AAPL' }),
  weight: decimalString('Share of the portfolio, in percent', '60'),
  price: decimalString('Price per share used for the quantity', '100'),
  priceSource: z
    .enum(Object.values(PRICE_SOURCES))
    .meta({ description: 'MARKET when the partner sent marketPrice, DEFAULT otherwise' }),
  amount: decimalString('USD allocated to this stock', '60.00'),
  quantity: decimalString('Shares to trade, rounded down to the configured decimals', '0.6'),
});

/** An order as returned by the API. */
export const orderResponseSchema = z
  .strictObject({
    id: z.uuid(),
    orderType: z.enum(ORDER_TYPES),
    status: z.enum(Object.values(ORDER_STATUSES)),
    totalAmount: decimalString('Total USD of the order', '100.00'),
    executeAt: z.iso.datetime().meta({ description: 'When the order executes (UTC): now if the market is open, else the next open' }),
    lines: z.array(orderLineResponseSchema),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    createdBy: z.string().meta({ description: 'Partner that created the order', example: 'partner-a' }),
  });

/** Body of a single-order response. */
export const orderBodySchema = z.strictObject({ data: orderResponseSchema });

/** Body of the order history response. */
export const orderListBodySchema = z.strictObject({ data: z.array(orderResponseSchema), meta: pageMetaSchema });

/** One line of an order as returned by the API. */
export type OrderLineResponse = z.output<typeof orderLineResponseSchema>;

/** An order as returned by the API. */
export type OrderResponse = z.output<typeof orderResponseSchema>;
