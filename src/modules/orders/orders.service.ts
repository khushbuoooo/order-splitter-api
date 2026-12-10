import { NotFoundError } from '../../shared/errors/app-error';
import type { Clock } from '../../shared/lib/clock';
import type { Page } from '../../shared/lib/pagination';
import type { ExecutionScheduler } from '../market';
import type { OrderRepository, OrderQuery } from './order.repository';
import type { OrderSplitter } from './order-splitter';
import { ORDER_STATUSES, type Order, type OrderRequest } from './order.types';

/** Generates a unique order id. */
export type IdGenerator = () => string;

/** Creates portfolio orders and serves a partner's order history. */
export class OrdersService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly splitter: OrderSplitter,
    private readonly scheduler: ExecutionScheduler,
    private readonly clock: Clock,
    private readonly generateId: IdGenerator,
  ) {}

  /** Splits the request into per-stock lines, schedules execution and records the order. */
  async createOrder(partnerId: string, request: OrderRequest): Promise<Order> {
    const placedAt = this.clock.now();
    const lines = await this.splitter.split(request.totalAmount, request.allocations);
    const order: Order = {
      id: this.generateId(),
      partnerId,
      orderType: request.orderType,
      status: ORDER_STATUSES.SCHEDULED,
      totalAmount: request.totalAmount,
      lines,
      executeAt: this.scheduler.nextExecutionTime(placedAt),
      createdAt: placedAt,
      updatedAt: placedAt,
      createdBy: partnerId,
    };
    await this.orders.save(order);
    return order;
  }

  /** The partner's orders, newest first. */
  listOrders(query: OrderQuery): Promise<Page<Order>> {
    return this.orders.findMany(query);
  }

  /** One of the partner's orders; another partner's order is reported as not found. */
  async getOrder(partnerId: string, id: string): Promise<Order> {
    const order = await this.orders.findById(partnerId, id);
    if (order === undefined) {
      throw new NotFoundError(`Order ${id} was not found`);
    }
    return order;
  }
}
