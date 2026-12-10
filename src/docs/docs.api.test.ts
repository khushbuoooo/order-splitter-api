import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { orderBodySchema } from '../modules/orders/orders.response.schema';
import { PARTNER_A_KEY, testApp } from '../test-support/test-app';

const SPEC_PATH = '/api-docs/openapi.json';

const operationSchema = z.looseObject({ responses: z.record(z.string(), z.unknown()) });
const specSchema = z.looseObject({
  openapi: z.string(),
  security: z.array(z.record(z.string(), z.array(z.string()))),
  paths: z.record(z.string(), z.record(z.string(), operationSchema)),
  components: z.looseObject({
    securitySchemes: z.record(z.string(), z.looseObject({ type: z.string(), in: z.string(), name: z.string() })),
    schemas: z.record(z.string(), z.looseObject({})),
  }),
});
const examplesSchema = z.looseObject({
  paths: z.looseObject({
    '/api/v1/orders': z.looseObject({
      post: z.looseObject({
        requestBody: z.looseObject({
          content: z.looseObject({
            'application/json': z.looseObject({
              examples: z.record(z.string(), z.looseObject({ value: z.unknown() })),
            }),
          }),
        }),
      }),
    }),
  }),
});

const fetchSpec = async () => (await request(testApp()).get(SPEC_PATH)).body as unknown;

describe('API documentation', () => {
  it('IONIXX-OS S-13: serves an OpenAPI 3.1 spec documenting every endpoint and its responses', async () => {
    const spec = specSchema.parse(await fetchSpec());
    expect(spec.openapi).toBe('3.1.0');
    const operations = Object.entries(spec.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect(operations.sort()).toEqual([
      'GET /api/v1/orders',
      'GET /api/v1/orders/{id}',
      'GET /health',
      'POST /api/v1/orders',
    ]);
    expect(Object.keys(spec.paths['/api/v1/orders']?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '413', '415', '422', '429']),
    );
  });

  it('IONIXX-OS S-13: describes the X-API-Key header so the Authorize button works', async () => {
    const spec = specSchema.parse(await fetchSpec());
    expect(Object.values(spec.components.securitySchemes)).toEqual([
      expect.objectContaining({ type: 'apiKey', in: 'header', name: 'X-API-Key' }),
    ]);
    expect(spec.security).toEqual([{ ApiKey: [] }]);
    expect(spec.paths['/health']?.get).toMatchObject({ security: [] });
  });

  it('IONIXX-OS S-13: documents the request exactly as the API validates it', async () => {
    const spec = specSchema.parse(await fetchSpec());
    expect(spec.components.schemas.CreateOrderRequest).toMatchObject({
      required: ['orderType', 'totalAmount', 'portfolio'],
      additionalProperties: false,
    });
    expect(Object.keys(spec.components.schemas)).toEqual(
      expect.arrayContaining(['CreateOrderRequest', 'Order', 'ErrorResponse']),
    );
  });

  it('IONIXX-OS S-13: every documented example request is accepted by the API and matches the documented response', async () => {
    const examples = examplesSchema.parse(await fetchSpec()).paths['/api/v1/orders'].post.requestBody.content[
      'application/json'
    ].examples;
    const app = testApp();
    expect(Object.keys(examples).length).toBeGreaterThanOrEqual(2);
    for (const { value } of Object.values(examples)) {
      const response = await request(app)
        .post('/api/v1/orders')
        .set('X-API-Key', PARTNER_A_KEY)
        .type('json')
        .send(JSON.stringify(value));
      expect(response.status).toBe(201);
      expect(() => orderBodySchema.parse(response.body)).not.toThrow();
    }
  });

  it('IONIXX-OS S-13: serves the Swagger UI page without an API key', async () => {
    const response = await request(testApp()).get('/api-docs/');
    expect(response.status).toBe(200);
    expect(response.type).toBe('text/html');
    expect(response.text).toContain('swagger-ui');
  });
});
