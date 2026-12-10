import { z } from 'zod';
import { ORDERS_PATH } from '../app';
import { createOrderSchema, listOrdersQuerySchema } from '../modules/orders/orders.schema';
import { orderResponseSchema } from '../modules/orders/orders.response.schema';
import { API_KEY_HEADER } from '../shared/middleware/authenticate';
import { errorResponseSchema, pageMetaSchema } from '../shared/http/response.schema';

const OPENAPI_VERSION = '3.1.0';
const JSON_MEDIA_TYPE = 'application/json';
const SECURITY_SCHEME = 'ApiKey';
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

type JsonSchema = z.core.JSONSchema.BaseSchema;

function toJsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const { $schema: dialect, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: 'any' });
  return rest;
}

const jsonContent = (schema: unknown) => ({ content: { [JSON_MEDIA_TYPE]: { schema } } });
const errorResponse = (description: string) => ({ description, ...jsonContent(ref('ErrorResponse')) });

const COMMON_ERRORS = {
  '401': errorResponse('Missing or unknown X-API-Key'),
  '422': errorResponse('Invalid input; `details` lists each problem'),
  '429': errorResponse('Rate limit exceeded'),
};

const CREATE_ORDER_EXAMPLES = {
  briefExample: {
    summary: 'The brief: $100 into AAPL 60% / TSLA 40% at the default $100 price',
    value: {
      orderType: 'BUY',
      totalAmount: 100,
      portfolio: { allocations: [{ symbol: 'AAPL', weight: 60 }, { symbol: 'TSLA', weight: 40 }] },
    },
  },
  sellWithMarketPrices: {
    summary: 'SELL with partner market prices (they override the default price)',
    value: {
      orderType: 'SELL',
      totalAmount: '2500.00',
      portfolio: {
        allocations: [
          { symbol: 'MSFT', weight: 50, marketPrice: '415.30' },
          { symbol: 'GOOGL', weight: 30, marketPrice: 172.5 },
          { symbol: 'VOO', weight: 20 },
        ],
      },
    },
  },
  fractionalWeights: {
    summary: 'Three equal-ish weights: leftover cents go to the largest remainders',
    value: {
      orderType: 'BUY',
      totalAmount: '1000.01',
      portfolio: {
        allocations: [
          { symbol: 'BRK.B', weight: '33.3333' },
          { symbol: 'MSFT', weight: '33.3333' },
          { symbol: 'GOOGL', weight: '33.3334' },
        ],
      },
    },
  },
} satisfies Record<string, { summary: string; value: z.input<typeof createOrderSchema> }>;

function queryParameters(): Array<Record<string, unknown>> {
  return Object.entries(toJsonSchema(listOrdersQuerySchema, 'input').properties ?? {}).map(([name, schema]) => ({
    name,
    in: 'query',
    required: false,
    description: typeof schema === 'object' ? schema.description : undefined,
    schema,
  }));
}

function paths(): Record<string, unknown> {
  return {
    [ORDERS_PATH]: {
      post: {
        tags: ['Orders'],
        summary: 'Split a portfolio amount into per-stock orders and schedule their execution',
        requestBody: {
          required: true,
          content: { [JSON_MEDIA_TYPE]: { schema: ref('CreateOrderRequest'), examples: CREATE_ORDER_EXAMPLES } },
        },
        responses: {
          '201': { description: 'Order created; Location header points at it', ...jsonContent(ref('OrderEnvelope')) },
          '400': errorResponse('Body is not valid JSON'),
          '413': errorResponse('Body over 100 kB'),
          '415': errorResponse('Content-Type is not application/json'),
          ...COMMON_ERRORS,
        },
      },
      get: {
        tags: ['Orders'],
        summary: "The caller's order history, newest first",
        parameters: queryParameters(),
        responses: { '200': { description: 'One page of orders', ...jsonContent(ref('OrderList')) }, ...COMMON_ERRORS },
      },
    },
    [`${ORDERS_PATH}/{id}`]: {
      get: {
        tags: ['Orders'],
        summary: "One of the caller's orders",
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'The order', ...jsonContent(ref('OrderEnvelope')) },
          '404': errorResponse('No such order for this partner'),
          ...COMMON_ERRORS,
        },
      },
    },
    '/health': {
      get: {
        tags: ['Operations'],
        summary: 'Liveness check',
        security: [],
        responses: { '200': { description: 'The service is up', ...jsonContent({ type: 'object' }) } },
      },
    },
  };
}

/** The OpenAPI document of the API, generated from the same zod schemas that validate requests and responses. */
export function buildOpenApiDocument(): Record<string, unknown> {
  return {
    openapi: OPENAPI_VERSION,
    info: {
      title: 'Order Splitter API',
      version: '1.0.0',
      description:
        'Splits a model portfolio amount into per-stock BUY/SELL orders and schedules them for the next market session. ' +
        'Click **Authorize** and enter a partner API key (from API_KEYS in .env) to try the endpoints. ' +
        'All decimals in responses are strings.',
    },
    security: [{ [SECURITY_SCHEME]: [] }],
    paths: paths(),
    components: {
      securitySchemes: { [SECURITY_SCHEME]: { type: 'apiKey', in: 'header', name: API_KEY_HEADER } },
      schemas: {
        CreateOrderRequest: toJsonSchema(createOrderSchema, 'input'),
        Order: toJsonSchema(orderResponseSchema, 'output'),
        OrderEnvelope: { type: 'object', required: ['data'], properties: { data: ref('Order') } },
        OrderList: {
          type: 'object',
          required: ['data', 'meta'],
          properties: { data: { type: 'array', items: ref('Order') }, meta: toJsonSchema(pageMetaSchema, 'output') },
        },
        ErrorResponse: toJsonSchema(errorResponseSchema, 'output'),
      },
    },
  };
}

