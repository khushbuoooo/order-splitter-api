import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import { createApp, ORDERS_PATH } from './app';
import type { AppConfig } from './config';
import { buildOpenApiDocument, createDocsRouter } from './docs';
import { MarketCalendar } from './modules/market';
import {
  createOrdersRouter,
  InMemoryOrderRepository,
  OrdersController,
  OrderSplitter,
  OrdersService,
  type IdGenerator,
} from './modules/orders';
import { FixedPriceProvider } from './modules/pricing';
import { ApiKeyAuthenticator } from './shared/auth/api-key-authenticator';
import { systemClock, type Clock } from './shared/lib/clock';
import { Decimal } from './shared/lib/decimal';
import type { Logger } from './shared/lib/logger';

/** Collaborators a caller may replace, such as a fixed clock in tests. */
export interface ContainerOverrides {
  readonly clock?: Clock;
  readonly generateId?: IdGenerator;
}

/** Composition root: creates every collaborator once and wires them into the Express app. */
export function buildApplication(config: AppConfig, logger: Logger, overrides: ContainerOverrides = {}): Express {
  const splitter = new OrderSplitter(new FixedPriceProvider(new Decimal(config.orders.defaultStockPrice)), {
    quantityDecimalPlaces: config.orders.quantityDecimalPlaces,
  });
  const service = new OrdersService(
    new InMemoryOrderRepository(config.orders.maxOrdersPerPartner, logger),
    splitter,
    new MarketCalendar(config.market),
    overrides.clock ?? systemClock,
    overrides.generateId ?? randomUUID,
  );
  return createApp({
    http: config.http,
    logger,
    authenticator: new ApiKeyAuthenticator(config.auth.credentials),
    ordersRouter: createOrdersRouter(new OrdersController(service, ORDERS_PATH)),
    docsRouter: createDocsRouter(buildOpenApiDocument()),
  });
}
