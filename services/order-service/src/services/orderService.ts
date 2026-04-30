import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

export class OrderService {
  static async createOrder(data: {
    userId: string;
    productId: string;
    quantity: number;
    totalAmount: number;
  }) {
    // 🛡️ THE OUTBOX PATTERN: Atomic Transaction
    return await prisma.$transaction(async (tx) => {
      // 1. Save the Order
      const newOrder = await tx.order.create({
        data: {
          ...data,
          status: 'PENDING',
        },
      });

      // 2. Save to Outbox (Atomic inside the same transaction)
      // Note: We use 'outbox' property which matches the model name in Prisma Client
      await (tx as any).outbox.create({
        data: {
          type: 'ORDER_CREATED',
          payload: {
            orderId: newOrder.id,
            productId: newOrder.productId,
            quantity: newOrder.quantity,
            userId: newOrder.userId,
          } as Prisma.InputJsonValue,
        },
      });

      console.log('📦 Order and Outbox entry saved atomically:', newOrder.id);
      return newOrder;
    });
  }

  static async getOrderById(id: string) {
    return prisma.order.findUnique({ where: { id } });
  }

  static async getAllOrders() {
    return prisma.order.findMany({ orderBy: { createdAt: 'desc' } });
  }

  static async updateOrderStatus(id: string, status: string) {
    return prisma.order.update({
      where: { id },
      data: { status },
    });
  }
}
