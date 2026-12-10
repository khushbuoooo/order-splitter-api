import request, { type Response } from 'supertest';
import type { Express } from 'express';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorResponseSchema } from '../../shared/http/response.schema';
import {
  capturingLogger,
  PARTNER_A_KEY,
  PARTNER_B_KEY,
  testApp,
  WEDNESDAY_DURING_SESSION,
} from '../../test-support/test-app';
import { orderBodySchema, orderListBodySchema } from './orders.response.schema';

const ORDERS = '/api/v1/orders';

const orderOf = (response: Response) => orderBodySchema.parse(response.body).data;
const listOf = (response: Response) => orderListBodySchema.parse(response.body);
const errorOf = (response: Response) => errorResponseSchema.parse(response.body).error;
const errorFields = (response: Response) => (errorOf(response).details ?? []).map((detail) => detail.field);

const aaplTsla = {
  orderType: 'BUY',
  totalAmount: 100,
  portfolio: { allocations: [{ symbol: 'AAPL', weight: 60 }, { symbol: 'TSLA', weight: 40 }] },
};

const post = (app: Express, body: unknown, key = PARTNER_A_KEY) =>
  request(app)
    .post(ORDERS)
    .set('X-API-Key', key)
    .type('json')
    .send(body === undefined ? '' : JSON.stringify(body));
const get = (app: Express, path: string, key = PARTNER_A_KEY) => request(app).get(path).set('X-API-Key', key);

describe('Orders API', () => {
  let app: Express;
  beforeEach(() => {
    app = testApp();
  });

  describe('POST /api/v1/orders', () => {
    it('IONIXX-OS AC-1: creates an order from a model portfolio and total amount (201 + Location)', async () => {
      const response = await post(app, aaplTsla);
      expect(response.status).toBe(201);
      expect(response.headers.location).toBe(`${ORDERS}/${orderOf(response).id}`);
    });

    it('IONIXX-OS AC-2: breaks $100 at 60/40 into $60 of AAPL and $40 of TSLA', async () => {
      const order = orderOf(await post(app, aaplTsla));
      expect(order.totalAmount).toBe('100.00');
      expect(order.lines.map((line) => line.amount)).toEqual(['60.00', '40.00']);
    });

    it('IONIXX-OS AC-3: returns the shares per stock at the purchase price', async () => {
      expect(orderOf(await post(app, aaplTsla)).lines).toEqual([
        { symbol: 'AAPL', weight: '60', price: '100', priceSource: 'DEFAULT', amount: '60.00', quantity: '0.6' },
        { symbol: 'TSLA', weight: '40', price: '100', priceSource: 'DEFAULT', amount: '40.00', quantity: '0.4' },
      ]);
    });

    it('IONIXX-OS AC-4: says when to execute: now during a session, next weekday open on a weekend', async () => {
      expect(orderOf(await post(app, aaplTsla)).executeAt).toBe(WEDNESDAY_DURING_SESSION.toISOString());
      const saturday = testApp({ now: new Date('2026-12-12T15:00:00.000Z') });
      const weekend = orderOf(await post(saturday, aaplTsla));
      expect(weekend.executeAt).toBe('2026-12-14T14:30:00.000Z');
      expect(weekend.status).toBe('SCHEDULED');
    });

    it('IONIXX-OS AC-6: honours the configured quantity decimal places', async () => {
      const seven = testApp({ env: { QUANTITY_DECIMAL_PLACES: '7' } });
      const body = { ...aaplTsla, portfolio: { allocations: [{ symbol: 'AAPL', weight: 100, marketPrice: 3 }] } };
      expect(orderOf(await post(app, body)).lines[0]?.quantity).toBe('33.333');
      expect(orderOf(await post(seven, body)).lines[0]?.quantity).toBe('33.3333333');
    });

    it('IONIXX-OS AC-8: uses the partner market price where given and the default elsewhere', async () => {
      const body = {
        ...aaplTsla,
        portfolio: { allocations: [{ symbol: 'AAPL', weight: 60, marketPrice: '187.25' }, { symbol: 'TSLA', weight: 40 }] },
      };
      const { lines } = orderOf(await post(app, body));
      expect(lines[0]).toMatchObject({ price: '187.25', priceSource: 'MARKET', quantity: '0.32' });
      expect(lines[1]).toMatchObject({ price: '100', priceSource: 'DEFAULT', quantity: '0.4' });
    });

    it('IONIXX-OS AC-9: accepts BUY and SELL orders', async () => {
      const buy = await post(app, aaplTsla);
      const sell = await post(app, { ...aaplTsla, orderType: 'SELL' });
      expect([buy.status, sell.status]).toEqual([201, 201]);
      expect([orderOf(buy).orderType, orderOf(sell).orderType]).toEqual(['BUY', 'SELL']);
      expect((await post(app, { ...aaplTsla, orderType: 'HOLD' })).status).toBe(422);
    });

    it('IONIXX-OS AC-10: accepts any portfolio: one stock, many stocks, fractional weights, string decimals', async () => {
      const single = await post(app, { ...aaplTsla, portfolio: { allocations: [{ symbol: 'VOO', weight: 100 }] } });
      expect(orderOf(single).lines).toHaveLength(1);
      const allocations = [
        { symbol: 'brk.b', weight: '33.3333' },
        { symbol: ' msft ', weight: 33.3333 },
        { symbol: 'GOOGL', weight: '33.3334' },
      ];
      const three = await post(app, { orderType: 'BUY', totalAmount: '1000.01', portfolio: { allocations } });
      expect(three.status).toBe(201);
      expect(orderOf(three).lines.map((line) => [line.symbol, line.amount])).toEqual([
        ['BRK.B', '333.34'],
        ['MSFT', '333.33'],
        ['GOOGL', '333.34'],
      ]);
    });

    it('IONIXX-OS X-1: rejects weights that do not add up to 100', async () => {
      const response = await post(app, {
        ...aaplTsla,
        portfolio: { allocations: [{ symbol: 'AAPL', weight: 60 }, { symbol: 'TSLA', weight: 30 }] },
      });
      expect(response.status).toBe(422);
      expect(errorFields(response)).toEqual(['portfolio.allocations']);
    });

    it('IONIXX-OS X-1: rejects weights that add up to more than 100', async () => {
      const response = await post(app, {
        ...aaplTsla,
        portfolio: { allocations: [{ symbol: 'AAPL', weight: 60 }, { symbol: 'TSLA', weight: 50 }] },
      });
      expect(response.status).toBe(422);
      expect(errorFields(response)).toEqual(['portfolio.allocations']);
    });

    it('IONIXX-OS X-1: rejects a symbol listed twice, case-insensitively', async () => {
      const response = await post(app, {
        ...aaplTsla,
        portfolio: { allocations: [{ symbol: 'AAPL', weight: 50 }, { symbol: 'aapl', weight: 50 }] },
      });
      expect(response.status).toBe(422);
      expect(errorFields(response)).toEqual(['portfolio.allocations.1.symbol']);
    });

    it('IONIXX-OS X-4: rejects an amount too small to buy the minimum quantity with 422', async () => {
      const response = await post(app, { ...aaplTsla, totalAmount: 0.05 });
      expect(response.status).toBe(422);
      expect(errorOf(response).code).toBe('QUANTITY_BELOW_MINIMUM');
      expect(errorFields(response)).toEqual(['AAPL', 'TSLA']);
    });

    it.each([
      ['a body that is not an object', [], ['(root)']],
      ['a missing order type', { totalAmount: 100, portfolio: aaplTsla.portfolio }, ['orderType']],
      ['a zero amount', { ...aaplTsla, totalAmount: 0 }, ['totalAmount']],
      ['a negative amount', { ...aaplTsla, totalAmount: -5 }, ['totalAmount']],
      ['sub-cent amounts', { ...aaplTsla, totalAmount: 10.001 }, ['totalAmount']],
      ['an amount over the limit', { ...aaplTsla, totalAmount: 1e10 }, ['totalAmount']],
      ['an amount in exponent form', { ...aaplTsla, totalAmount: '1e2' }, ['totalAmount']],
      ['an amount of the wrong type', { ...aaplTsla, totalAmount: true }, ['totalAmount']],
      ['an empty portfolio', { ...aaplTsla, portfolio: { allocations: [] } }, ['portfolio.allocations']],
      [
        'an invalid symbol',
        { ...aaplTsla, portfolio: { allocations: [{ symbol: '1AAPL;DROP', weight: 100 }] } },
        ['portfolio.allocations.0.symbol'],
      ],
      [
        'a zero weight',
        { ...aaplTsla, portfolio: { allocations: [{ symbol: 'AAPL', weight: 0 }, { symbol: 'TSLA', weight: 100 }] } },
        ['portfolio.allocations.0.weight'],
      ],
      [
        'a negative market price',
        { ...aaplTsla, portfolio: { allocations: [{ symbol: 'AAPL', weight: 100, marketPrice: -1 }] } },
        ['portfolio.allocations.0.marketPrice'],
      ],
      ['an unknown field', { ...aaplTsla, userEmail: 'someone@example.com' }, ['(root)']],
    ])('IONIXX-OS S-4: rejects %s with 422 and points at the field', async (_case, body, fields) => {
      const response = await post(app, body);
      expect(response.status).toBe(422);
      expect(errorOf(response).code).toBe('VALIDATION_FAILED');
      expect(errorFields(response)).toEqual(fields);
    });

    it('IONIXX-OS S-4: rejects more than 100 allocations', async () => {
      const allocations = Array.from({ length: 101 }, (_, index) => ({ symbol: `S${String(index)}`, weight: 1 }));
      const response = await post(app, { ...aaplTsla, portfolio: { allocations } });
      expect(response.status).toBe(422);
    });

    it('IONIXX-OS S-4: answers malformed JSON with 400, non-JSON with 415 and oversize bodies with 413', async () => {
      const malformed = await request(app)
        .post(ORDERS)
        .set('X-API-Key', PARTNER_A_KEY)
        .set('Content-Type', 'application/json')
        .send('{"orderType": ');
      expect([malformed.status, errorOf(malformed).code]).toEqual([400, 'MALFORMED_JSON']);
      const text = await request(app).post(ORDERS).set('X-API-Key', PARTNER_A_KEY).type('text/plain').send('hi');
      expect([text.status, errorOf(text).code]).toEqual([415, 'UNSUPPORTED_MEDIA_TYPE']);
      const huge = await post(app, { ...aaplTsla, padding: 'x'.repeat(200_000) });
      expect([huge.status, errorOf(huge).code]).toEqual([413, 'PAYLOAD_TOO_LARGE']);
    });

    it('IONIXX-OS S-9: records when and by whom the order was created', async () => {
      expect(orderOf(await post(app, aaplTsla))).toMatchObject({
        createdAt: WEDNESDAY_DURING_SESSION.toISOString(),
        updatedAt: WEDNESDAY_DURING_SESSION.toISOString(),
        createdBy: 'partner-a',
      });
    });
  });

  describe('GET /api/v1/orders', () => {
    it('IONIXX-OS AC-5: returns the partner\'s historic orders, newest first', async () => {
      const first = orderOf(await post(app, aaplTsla));
      const second = orderOf(await post(app, { ...aaplTsla, orderType: 'SELL' }));
      const response = await get(app, ORDERS);
      expect(response.status).toBe(200);
      const { data } = listOf(response);
      expect(data.map((order) => order.id)).toEqual([second.id, first.id]);
      expect(data[0]).toEqual(second);
    });

    it('IONIXX-OS AC-5: filters history by order type', async () => {
      await post(app, aaplTsla);
      await post(app, { ...aaplTsla, orderType: 'SELL' });
      const { data } = listOf(await get(app, `${ORDERS}?orderType=SELL`));
      expect(data.map((order) => order.orderType)).toEqual(['SELL']);
    });

    it('IONIXX-OS S-7: paginates with a default of 20 and clamps limits above 100', async () => {
      await Promise.all(Array.from({ length: 25 }, () => post(app, aaplTsla)));
      const firstPage = listOf(await get(app, ORDERS));
      expect(firstPage.data).toHaveLength(20);
      expect(firstPage.meta).toEqual({ page: 1, limit: 20, total: 25, totalPages: 2 });
      expect(listOf(await get(app, `${ORDERS}?page=2`)).data).toHaveLength(5);
      expect(listOf(await get(app, `${ORDERS}?limit=500`)).meta.limit).toBe(100);
    });

    it.each(['page=0', 'limit=0', 'page=abc', 'orderType=HOLD', 'sort=desc'])(
      'IONIXX-OS S-4: rejects the query %s with 422',
      async (query) => {
        expect((await get(app, `${ORDERS}?${query}`)).status).toBe(422);
      },
    );

    it('IONIXX-OS S-6: never shows one partner the orders of another', async () => {
      await post(app, aaplTsla, PARTNER_A_KEY);
      const { data, meta } = listOf(await get(app, ORDERS, PARTNER_B_KEY));
      expect(data).toEqual([]);
      expect(meta.total).toBe(0);
    });

    it('IONIXX-OS S-3: history does not survive an application restart', async () => {
      await post(app, aaplTsla);
      const restarted = testApp();
      expect(listOf(await get(restarted, ORDERS)).data).toEqual([]);
    });
  });

  describe('GET /api/v1/orders/:id', () => {
    it('IONIXX-OS S-1: reads one order by id', async () => {
      const created = orderOf(await post(app, aaplTsla));
      const response = await get(app, `${ORDERS}/${created.id}`);
      expect(response.status).toBe(200);
      expect(orderOf(response)).toEqual(created);
    });

    it('IONIXX-OS S-6: answers 404 for another partner\'s order, exactly as for a missing one', async () => {
      const created = orderOf(await post(app, aaplTsla, PARTNER_A_KEY));
      const foreign = await get(app, `${ORDERS}/${created.id}`, PARTNER_B_KEY);
      const missing = await get(app, `${ORDERS}/00000000-0000-4000-8000-000000000000`, PARTNER_B_KEY);
      expect([foreign.status, missing.status]).toEqual([404, 404]);
      expect(errorOf(foreign).code).toBe(errorOf(missing).code);
    });

    it('IONIXX-OS S-4: answers a malformed percent-encoded id with 400 in the error shape', async () => {
      const response = await get(app, `${ORDERS}/%E0%A4%A`);
      expect(response.status).toBe(400);
      expect(errorOf(response).code).toBe('BAD_REQUEST');
    });

    it('IONIXX-OS S-4: rejects an id that is not a UUID with 422', async () => {
      expect((await get(app, `${ORDERS}/not-a-uuid`)).status).toBe(422);
    });
  });

  describe('cross-cutting', () => {
    it.each([
      ['no API key', undefined],
      ['an unknown API key', 'not-a-real-key-000000'],
    ])('IONIXX-OS S-5: answers 401 to a request with %s', async (_case, key) => {
      const call = request(app).get(ORDERS);
      const response = await (key === undefined ? call : call.set('X-API-Key', key));
      expect(response.status).toBe(401);
      expect(errorOf(response).code).toBe('UNAUTHORIZED');
      const create = request(app).post(ORDERS).send(aaplTsla);
      expect((await create).status).toBe(401);
    });

    it('IONIXX-OS S-5: authenticates before reading the body, so bad JSON without a key is 401', async () => {
      const response = await request(app).post(ORDERS).set('Content-Type', 'application/json').send('{"broken": ');
      expect(response.status).toBe(401);
    });

    it('IONIXX-OS S-8: answers 429 once a client exceeds the rate limit', async () => {
      const limited = testApp({ env: { RATE_LIMIT_MAX_REQUESTS: '2' } });
      await get(limited, ORDERS);
      await get(limited, ORDERS);
      const response = await get(limited, ORDERS);
      expect(response.status).toBe(429);
      expect(errorOf(response).code).toBe('RATE_LIMITED');
    });

    it('IONIXX-OS S-2: logs every request with its response time in milliseconds', async () => {
      const { logger, lines } = capturingLogger();
      const timed = testApp({ logger });
      const response = await post(timed, aaplTsla);
      const entry = lines().find((line) => line.path === ORDERS);
      expect(entry).toMatchObject({ method: 'POST', status: 201, requestId: response.headers['x-request-id'] });
      expect(entry?.durationMs).toEqual(expect.any(Number));
      expect(entry?.msg).toMatch(/^POST \/api\/v1\/orders 201 \d+\.\d{3} ms$/);
    });

    it('IONIXX-OS S-1: answers unknown routes with 404 in the error shape', async () => {
      const response = await get(app, '/api/v1/portfolios');
      expect(response.status).toBe(404);
      expect(errorOf(response).code).toBe('NOT_FOUND');
    });

    it('IONIXX-OS S-1: exposes an unauthenticated health check', async () => {
      const response = await request(app).get('/health');
      expect(response.status).toBe(200);
      expect(z.object({ status: z.literal('ok') }).parse(response.body)).toEqual({ status: 'ok' });
    });
  });
});
