import express, { Request, Response } from 'express';
import { env } from './config/env';
import { connectQueue } from './queue/rabbitmq';
import orderRoutes from './routes/orderRoutes';
import { errorHandler } from './middlewares/errorHandler';
import { createLogger, correlationMiddleware, ShutdownManager, setupMetrics } from '@nexus/common';
import { OrderService } from './services/orderService'; // Performans için üst seviyeye aldık

import { startOutboxWorker } from './queue/outboxWorker';

const logger = createLogger('order-service');
const app = express();
const PORT = env.PORT;

app.use(express.json());
app.use(correlationMiddleware);
setupMetrics(app, 'order-service');
app.use(express.static('public'));

// Routes
app.use('/orders', orderRoutes);

// Health Check
app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'Order Service is up and running', env: env.NODE_ENV });
});

app.use(errorHandler);

const start = async () => {
    try {
        const channel = await connectQueue();
        
        // 🚀 Start the Outbox Worker
        startOutboxWorker();
        
        // 1. Listen for Stock updates
        const stockQ = await channel.assertQueue('order_service_stock_updates', { exclusive: false });
        await channel.bindQueue(stockQ.queue, 'stock_events', '');

        await channel.consume(stockQ.queue, async (msg: any) => {
            if (msg) {
                const data = JSON.parse(msg.content.toString());
                const { event, orderId } = data;
                
                if (event === 'STOCK_NOT_AVAILABLE') {
                    logger.warn(`Saga Failure (Stock): Order cancelled - ID: ${orderId}`);
                    await OrderService.updateOrderStatus(orderId, 'CANCELLED');
                } else {
                    logger.info(`Saga Progress: Stock reserved, waiting for payment... - ID: ${orderId}`);
                }
                channel.ack(msg);
            }
        });

        // 2. Saga Finalization
        const paymentQ = await channel.assertQueue('order_service_payment_updates', { exclusive: false });
        await channel.bindQueue(paymentQ.queue, 'payment_events', '');

        await channel.consume(paymentQ.queue, async (msg: any) => {
            if (msg) {
                const data = JSON.parse(msg.content.toString());
                const { event, orderId } = data;

                if (event === 'PAYMENT_COMPLETED') {
                    logger.info(`Saga Success: Order confirmed after payment - ID: ${orderId}`);
                    await OrderService.updateOrderStatus(orderId, 'CONFIRMED');
                } else if (event === 'PAYMENT_FAILED') {
                    logger.error(`Saga Failure (Payment): Order cancelled - ID: ${orderId}`);
                    await OrderService.updateOrderStatus(orderId, 'CANCELLED');
                }
                channel.ack(msg);
            }
        });

        const server = app.listen(PORT, () => {
            logger.info(`🚀 Order Service running on http://localhost:${PORT}`);
        });

        // --- Graceful Shutdown Registration ---
        
        ShutdownManager.register('HTTP Server', async () => {
            return new Promise((resolve) => server.close(() => resolve()));
        });

        ShutdownManager.register('RabbitMQ Channel', async () => {
            await channel.close();
        });

        ShutdownManager.listen(logger);

    } catch (error) {
        logger.error(`Failed to start server: ${(error as Error).message}`);
        process.exit(1);
    }
};

start();
