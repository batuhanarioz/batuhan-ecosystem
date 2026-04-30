import express from 'express';
import amqp from 'amqplib';
import dotenv from 'dotenv';
import cors from 'cors';
import { createLogger, correlationMiddleware, ShutdownManager } from '@nexus/common';

dotenv.config();

const logger = createLogger('payment-service');
const app = express();
const PORT = 3006;

app.use(express.json());
app.use(cors());
app.use(correlationMiddleware);

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://user:password@localhost:5672';

async function start() {
    try {
        const connection = await amqp.connect(RABBITMQ_URL);
        const channel = await connection.createChannel();
        
        await channel.assertExchange('stock_events', 'fanout', { durable: true });
        await channel.assertExchange('payment_events', 'fanout', { durable: true });

        const q = await channel.assertQueue('payment_service_stock_updates', { exclusive: false });
        await channel.bindQueue(q.queue, 'stock_events', '');

        logger.info('💳 Payment Service listening for STOCK_RESERVED events...');

        channel.consume(q.queue, async (msg: any) => {
            if (msg) {
                const data = JSON.parse(msg.content.toString());
                if (data.event === 'STOCK_RESERVED') {
                    logger.info(`💰 Processing payment for Order: ${data.orderId}`);
                    
                    const isSuccess = Math.random() > 0.3; // 70% success rate

                    setTimeout(async () => {
                        if (isSuccess) {
                            logger.info(`✅ Payment Successful: ${data.orderId}`);
                            channel.publish('payment_events', '', Buffer.from(JSON.stringify({
                                event: 'PAYMENT_COMPLETED',
                                orderId: data.orderId
                            })));
                        } else {
                            logger.warn(`❌ Payment Failed! Triggering Compensation: ${data.orderId}`);
                            channel.publish('payment_events', '', Buffer.from(JSON.stringify({
                                event: 'PAYMENT_FAILED',
                                orderId: data.orderId,
                                productId: data.productId,
                                quantity: data.quantity
                            })));
                        }
                    }, 2000);
                }
                channel.ack(msg);
            }
        });

        const server = app.listen(PORT, () => {
            logger.info(`🚀 Payment Service running on http://localhost:${PORT}`);
        });

        // --- Graceful Shutdown ---
        ShutdownManager.register('HTTP Server', async () => {
            return new Promise((resolve) => server.close(() => resolve()));
        });
        ShutdownManager.register('RabbitMQ', async () => {
            await channel.close();
            await connection.close();
        });
        ShutdownManager.listen(logger);

    } catch (err) {
        logger.error(`Failed to start Payment Service: ${(err as Error).message}`);
    }
}

start();
