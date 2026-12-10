import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../shared/lib/decimal';
import { InMemoryOrderRepository } from './order.repository';
import { ORDER_STATUSES, type Order, type OrderType } from './order.types';

const order = (id: string, partnerId: string, orderType: OrderType = 'BUY'): Order => {
  const at = new Date('2026-12-09T15:00:00Z');
  return {
    id,
    partnerId,
    orderType,
    status: ORDER_STATUSES.SCHEDULED,
    totalAmount: new Decimal(100),
    lines: [],
    executeAt: at,
    createdAt: at,
    updatedAt: at,
    createdBy: partnerId,
  };
};
const repository = (capacity = 100) => new InMemoryOrderRepository(capacity, pino({ level: 'silent' }));
const ids = (orders: readonly Order[]) => orders.map((item) => item.id);

describe('InMemoryOrderRepository', () => {
  it('IONIXX-OS S-6: finds an order only for the partner that owns it', async () => {
    const store = repository();
    await store.save(order('o1', 'partner-a'));
    expect(await store.findById('partner-a', 'o1')).toMatchObject({ id: 'o1' });
    expect(await store.findById('partner-b', 'o1')).toBeUndefined();
    expect(await store.findById('partner-a', 'missing')).toBeUndefined();
  });

  it('IONIXX-OS AC-5: lists a partner\'s orders newest first, filtered by type', async () => {
    const store = repository();
    await store.save(order('o1', 'partner-a', 'BUY'));
    await store.save(order('o2', 'partner-b', 'BUY'));
    await store.save(order('o3', 'partner-a', 'SELL'));
    await store.save(order('o4', 'partner-a', 'BUY'));
    const all = await store.findMany({ partnerId: 'partner-a', page: 1, limit: 20 });
    expect(ids(all.items)).toEqual(['o4', 'o3', 'o1']);
    expect(all.total).toBe(3);
    const sells = await store.findMany({ partnerId: 'partner-a', orderType: 'SELL', page: 1, limit: 20 });
    expect(ids(sells.items)).toEqual(['o3']);
  });

  it('IONIXX-OS S-7: returns the requested page and the total count', async () => {
    const store = repository();
    for (const id of ['o1', 'o2', 'o3', 'o4', 'o5']) {
      await store.save(order(id, 'partner-a'));
    }
    const second = await store.findMany({ partnerId: 'partner-a', page: 2, limit: 2 });
    expect(ids(second.items)).toEqual(['o3', 'o2']);
    expect(second.total).toBe(5);
    const beyond = await store.findMany({ partnerId: 'partner-a', page: 4, limit: 2 });
    expect(beyond.items).toEqual([]);
  });

  it('IONIXX-OS S-3: is bounded, evicting the oldest order once full', async () => {
    const store = repository(2);
    await store.save(order('o1', 'partner-a'));
    await store.save(order('o2', 'partner-a'));
    await store.save(order('o3', 'partner-a'));
    expect(ids((await store.findMany({ partnerId: 'partner-a', page: 1, limit: 20 })).items)).toEqual(['o3', 'o2']);
  });

  it('IONIXX-OS S-6: one partner filling its history never evicts another partner\'s orders', async () => {
    const store = repository(2);
    await store.save(order('b1', 'partner-b'));
    for (const id of ['a1', 'a2', 'a3', 'a4']) {
      await store.save(order(id, 'partner-a'));
    }
    expect(await store.findById('partner-b', 'b1')).toMatchObject({ id: 'b1' });
    expect(ids((await store.findMany({ partnerId: 'partner-a', page: 1, limit: 20 })).items)).toEqual(['a4', 'a3']);
  });
});
