import { Request, Response, NextFunction } from 'express';
import { OrderService } from '../services/orderService';

export class OrderController {
  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      // Data is already validated by the Route-level middleware (Schemas.order.create)
      const orderData = {
        ...req.body,
        userId: (req as any).user?.id || 'anonymous' // Auth-guard'dan gelen user id
      };

      // Business Logic
      const order = await OrderService.createOrder(orderData);

      res.status(201).json({
        message: 'Order created successfully',
        id: order.id,
        status: order.status
      });
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const order = await OrderService.getOrderById(req.params.id as string);
      if (!order) {
        return res.status(404).json({ message: 'Order not found' });
      }
      res.json(order);
    } catch (error) {
      next(error);
    }
  }

  static async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await OrderService.getAllOrders();
      res.json(orders);
    } catch (error) {
      next(error);
    }
  }
}
