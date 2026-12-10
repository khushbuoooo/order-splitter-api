import { AMOUNT_DECIMAL_PLACES, type Order, type OrderLine } from './order.types';
import type { OrderLineResponse, OrderResponse } from './orders.response.schema';

const toLineResponse = (line: OrderLine): OrderLineResponse => ({
  symbol: line.symbol,
  weight: line.weight.toFixed(),
  price: line.price.toFixed(),
  priceSource: line.priceSource,
  amount: line.amount.toFixed(AMOUNT_DECIMAL_PLACES),
  quantity: line.quantity.toFixed(),
});

/** Maps a stored order to its API representation. */
export function toOrderResponse(order: Order): OrderResponse {
  return {
    id: order.id,
    orderType: order.orderType,
    status: order.status,
    totalAmount: order.totalAmount.toFixed(AMOUNT_DECIMAL_PLACES),
    executeAt: order.executeAt.toISOString(),
    lines: order.lines.map(toLineResponse),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    createdBy: order.createdBy,
  };
}
