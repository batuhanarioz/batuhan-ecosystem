import express, { Request, Response } from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import { env } from './config/env';
import { connectQueue } from './queue/rabbitmq';
import OrderIndex from './models/OrderIndex';
import { createLogger, correlationMiddleware, ShutdownManager } from '@nexus/common';

const logger = createLogger('search-service');
const app = express();
const PORT = env.PORT;

app.use(express.json());
app.use(cors());
app.use(correlationMiddleware);

// Search API
app.get('/search', async (req: Request, res: Response) => {
  const { q } = req.query;
  if (!q) return res.json([]);

  try {
    const results = await OrderIndex.find({
      $or: [
        { productId: { $regex: q as string, $options: 'i' } },
        { orderId: { $regex: q as string, $options: 'i' } }
      ]
    }).limit(10);

    res.json(results);
  } catch (err) {
    logger.error(`Search error: ${(err as Error).message}`);
    res.status(500).json({ error: 'Search failed' });
  }
});

const start = async () => {
  try {
    await mongoose.connect(env.MONGO_URI);
    logger.info('🍃 Search Service connected to MongoDB');

    const channel = await connectQueue();

    // 1. Initial Indexing
    await channel.consume('search_service_orders', async (msg: any) => {
      if (msg) {
        const orderData = JSON.parse(msg.content.toString());
        logger.info(`🔍 Indexing new order: ${orderData.orderId}`);

        await OrderIndex.findOneAndUpdate(
          { orderId: orderData.orderId },
          { ...orderData, status: 'PENDING' },
          { upsert: true }
        );
        channel.ack(msg);
      }
    });

    // 2. Status Updates
    await channel.consume('search_service_stock_updates', async (msg: any) => {
      if (msg) {
        const data = JSON.parse(msg.content.toString());
        const { event, orderId } = data;

        logger.info(`🔍 Updating index status for ${orderId}: ${event}`);
        const status = event === 'STOCK_RESERVED' ? 'CONFIRMED' : 'CANCELLED';

        await OrderIndex.findOneAndUpdate({ orderId }, { status });
        channel.ack(msg);
      }
    });

    const server = app.listen(PORT, () => {
      logger.info(`🚀 Search Service running on http://localhost:${PORT}`);
    });

    // --- Graceful Shutdown ---
    ShutdownManager.register('HTTP Server', async () => {
      return new Promise((resolve) => server.close(() => resolve()));
    });
    ShutdownManager.register('MongoDB', async () => {
      await mongoose.connection.close();
    });
    ShutdownManager.register('RabbitMQ', async () => {
      await channel.close();
    });
    ShutdownManager.listen(logger);

  } catch (error) {
    logger.error(`Failed to start Search Service: ${(error as Error).message}`);
  }
};

start();
