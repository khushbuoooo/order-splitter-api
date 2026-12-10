import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../shared/http/http-status';
import { toPageMeta } from '../../shared/lib/pagination';
import { authenticatedPartnerId } from '../../shared/middleware/authenticate';
import { parseRequest } from '../../shared/validation/parse-request';
import { toOrderResponse } from './orders.presenter';
import { createOrderSchema, listOrdersQuerySchema, orderIdParamsSchema } from './orders.schema';
import type { OrdersService } from './orders.service';

/** HTTP handlers for the orders resource: validate input, call the service, shape the response. */
export class OrdersController {
  constructor(
    private readonly service: OrdersService,
    private readonly resourcePath: string,
  ) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const { orderType, totalAmount, portfolio } = parseRequest(createOrderSchema, req.body);
    const order = await this.service.createOrder(authenticatedPartnerId(res), {
      orderType,
      totalAmount,
      allocations: portfolio.allocations,
    });
    res
      .status(HTTP_STATUS.CREATED)
      .location(`${this.resourcePath}/${order.id}`)
      .json({ data: toOrderResponse(order) });
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const query = parseRequest(listOrdersQuerySchema, req.query);
    const page = await this.service.listOrders({ ...query, partnerId: authenticatedPartnerId(res) });
    res.json({ data: page.items.map(toOrderResponse), meta: toPageMeta(query, page.total) });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseRequest(orderIdParamsSchema, req.params);
    const order = await this.service.getOrder(authenticatedPartnerId(res), id);
    res.json({ data: toOrderResponse(order) });
  };
}
