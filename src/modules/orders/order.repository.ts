import type { Logger } from '../../shared/lib/logger';
import { paginate, type Page, type PageRequest } from '../../shared/lib/pagination';
import type { Order, OrderType } from './order.types';

/** Filters for a partner's order history. */
export interface OrderQuery extends PageRequest {
  readonly partnerId: string;
  readonly orderType?: OrderType | undefined;
}

/** Storage of orders; every read is scoped to the owning partner. */
export interface OrderRepository {
  save(order: Order): Promise<void>;
  findById(partnerId: string, id: string): Promise<Order | undefined>;
  findMany(query: OrderQuery): Promise<Page<Order>>;
}

/** Process-memory order store, lost on restart; keeps at most `capacityPerPartner` orders per partner. */
export class InMemoryOrderRepository implements OrderRepository {
  private readonly ordersByPartner = new Map<string, Map<string, Order>>();

  constructor(
    private readonly capacityPerPartner: number,
    private readonly logger: Logger,
  ) {}

  save(order: Order): Promise<void> {
    const orders = this.ordersByPartner.get(order.partnerId) ?? new Map<string, Order>();
    if (orders.size >= this.capacityPerPartner) {
      this.evictOldest(orders, order.partnerId);
    }
    orders.set(order.id, order);
    this.ordersByPartner.set(order.partnerId, orders);
    return Promise.resolve();
  }

  findById(partnerId: string, id: string): Promise<Order | undefined> {
    return Promise.resolve(this.ordersByPartner.get(partnerId)?.get(id));
  }

  /** Newest first: a Map iterates in insertion order, which is creation order. */
  findMany({ partnerId, orderType, page, limit }: OrderQuery): Promise<Page<Order>> {
    const matching = [...(this.ordersByPartner.get(partnerId)?.values() ?? [])]
      .filter((order) => orderType === undefined || order.orderType === orderType)
      .reverse();
    return Promise.resolve(paginate(matching, { page, limit }));
  }

  private evictOldest(orders: Map<string, Order>, partnerId: string): void {
    const oldest = orders.keys().next();
    if (oldest.done !== true) {
      orders.delete(oldest.value);
      this.logger.warn(
        { partnerId, orderId: oldest.value, capacityPerPartner: this.capacityPerPartner },
        'Partner order history full; evicted its oldest order',
      );
    }
  }
}
