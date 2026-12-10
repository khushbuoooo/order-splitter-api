import { Router } from 'express';
import { requireJson } from '../../shared/middleware/require-json';
import type { OrdersController } from './orders.controller';

/** Routes of the orders resource, mounted under its collection path. */
export function createOrdersRouter(controller: OrdersController): Router {
  const router = Router();
  router.post('/', requireJson, controller.create);
  router.get('/', controller.list);
  router.get('/:id', controller.getById);
  return router;
}
