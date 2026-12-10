import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from '../../shared/errors/app-error';
import { Decimal } from '../../shared/lib/decimal';
import { FixedPriceProvider } from '../pricing';
import { OrderSplitter } from './order-splitter';
import type { Allocation } from './order.types';

const DEFAULT_PRICE = new Decimal(100);
const splitter = (quantityDecimalPlaces = 3) =>
  new OrderSplitter(new FixedPriceProvider(DEFAULT_PRICE), { quantityDecimalPlaces });
const allocation = (symbol: string, weight: string, marketPrice?: string): Allocation => ({
  symbol,
  weight: new Decimal(weight),
  marketPrice: marketPrice === undefined ? undefined : new Decimal(marketPrice),
});
const view = (lines: Awaited<ReturnType<OrderSplitter['split']>>) =>
  lines.map((line) => ({
    symbol: line.symbol,
    amount: line.amount.toFixed(2),
    price: line.price.toFixed(),
    priceSource: line.priceSource,
    quantity: line.quantity.toFixed(),
  }));

describe('OrderSplitter', () => {
  it('IONIXX-OS AC-3: $100 at 60/40 AAPL/TSLA at the $100 default buys 0.6 and 0.4 shares', async () => {
    const lines = await splitter().split(new Decimal(100), [allocation('AAPL', '60'), allocation('TSLA', '40')]);
    expect(view(lines)).toEqual([
      { symbol: 'AAPL', amount: '60.00', price: '100', priceSource: 'DEFAULT', quantity: '0.6' },
      { symbol: 'TSLA', amount: '40.00', price: '100', priceSource: 'DEFAULT', quantity: '0.4' },
    ]);
  });

  it('IONIXX-OS AC-7: prices every stock without a market price at the fixed default', async () => {
    const lines = await splitter().split(new Decimal(500), [allocation('MSFT', '100')]);
    expect(view(lines)[0]).toMatchObject({ price: '100', priceSource: 'DEFAULT', quantity: '5' });
  });

  it('IONIXX-OS AC-8: a partner market price takes priority over the default price', async () => {
    const prices = new FixedPriceProvider(DEFAULT_PRICE);
    const getPrice = vi.spyOn(prices, 'getPrice');
    const lines = await new OrderSplitter(prices, { quantityDecimalPlaces: 3 }).split(new Decimal(100), [
      allocation('AAPL', '60', '200'),
      allocation('TSLA', '40'),
    ]);
    expect(view(lines)).toEqual([
      { symbol: 'AAPL', amount: '60.00', price: '200', priceSource: 'MARKET', quantity: '0.3' },
      { symbol: 'TSLA', amount: '40.00', price: '100', priceSource: 'DEFAULT', quantity: '0.4' },
    ]);
    expect(getPrice).toHaveBeenCalledTimes(1);
    expect(getPrice).toHaveBeenCalledWith('TSLA');
  });

  it('IONIXX-OS AC-6: quantities follow the configured decimal places (3 today, 7 later)', async () => {
    const portfolio = [allocation('AAPL', '100', '3')];
    const [atThree] = await splitter(3).split(new Decimal(10), portfolio);
    const [atSeven] = await splitter(7).split(new Decimal(10), portfolio);
    expect(atThree?.quantity.toFixed()).toBe('3.333');
    expect(atSeven?.quantity.toFixed()).toBe('3.3333333');
  });

  it('IONIXX-OS X-3: rounds quantity down so the order never exceeds its allocated amount', async () => {
    const [line] = await splitter(3).split(new Decimal(100), [allocation('XYZ', '100', '0.0006')]);
    expect(line?.quantity.toFixed()).toBe('166666.666');
    expect(line?.quantity.times('0.0006').lte(100)).toBe(true);
  });

  it('IONIXX-OS X-4: rejects a line whose quantity rounds down to zero, naming the stock', async () => {
    const attempt = splitter(3).split(new Decimal('0.05'), [allocation('AAPL', '50'), allocation('TSLA', '50')]);
    await expect(attempt).rejects.toBeInstanceOf(AppError);
    await expect(attempt).rejects.toMatchObject({
      code: ERROR_CODES.QUANTITY_BELOW_MINIMUM,
      details: [
        { field: 'AAPL', message: expect.any(String) as unknown },
        { field: 'TSLA', message: expect.any(String) as unknown },
      ],
    });
  });

  it('IONIXX-OS AC-9: the split is the same for any order type (it takes no side)', async () => {
    const lines = await splitter().split(new Decimal(1), [allocation('AAPL', '100')]);
    expect(view(lines)[0]?.quantity).toBe('0.01');
  });
});
