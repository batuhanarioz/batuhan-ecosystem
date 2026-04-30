import express, { Request, Response } from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectQueue } from './queue/rabbitmq';
import Stock from './models/Stock';
import { redisClient } from './config/redis';
import { createLogger, correlationMiddleware, ShutdownManager, Schemas, validate, setupMetrics } from '@nexus/common';

dotenv.config();

const logger = createLogger('stock-service');
const app = express();
const PORT = process.env.PORT || 3002;

app.use(express.json());
app.use(cors());
app.use(correlationMiddleware);
setupMetrics(app, 'stock-service');

app.get('/health', (req: Request, res: Response) => res.json({ status: 'Stock Service is healthy' }));

app.get('/stocks', async (req: Request, res: Response) => {
  try {
    const cacheKey = 'nexus:all_stocks';
    const cachedStocks = await redisClient.get(cacheKey);
    if (cachedStocks) return res.json(JSON.parse(cachedStocks));

    const stocks = await Stock.find();
    await redisClient.setEx(cacheKey, 60, JSON.stringify(stocks));
    res.json(stocks);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/stocks/refill', validate(Schemas.stock.refill), async (req: Request, res: Response) => {
    const { productId, quantity } = req.body;
    await Stock.findOneAndUpdate({ productId }, { $inc: { quantity } }, { upsert: true });
    await redisClient.del('nexus:all_stocks');
    res.json({ message: 'Stock refilled' });
});

const start = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI!);
    await redisClient.connect();
    const channel = await connectQueue();

    // 📦 SAGA STEP 1: Listen for Order Created
    const q = await channel.assertQueue('stock_service_orders', { exclusive: false });
    await channel.consume(q.queue, async (msg: any) => {
      if (msg) {
        const { orderId, productId, quantity } = JSON.parse(msg.content.toString());
        logger.info(`📦 Checking stock for Order: ${orderId}`);

        const stock = await Stock.findOne({ productId });
        if (stock && stock.quantity >= quantity) {
          // Success: Reserve Stock
          await Stock.updateOne({ productId }, { $inc: { quantity: -quantity } });
          await redisClient.del('nexus:all_stocks');
          
          logger.info(`✅ Stock reserved for Order: ${orderId}`);
          channel.publish('stock_events', '', Buffer.from(JSON.stringify({
            event: 'STOCK_RESERVED',
            orderId, productId, quantity
          })));
        } else {
          // Failure: Stock Not Available
          logger.warn(`❌ Stock insufficient for Order: ${orderId}`);
          channel.publish('stock_events', '', Buffer.from(JSON.stringify({
            event: 'STOCK_NOT_AVAILABLE',
            orderId
          })));
        }
        channel.ack(msg);
      }
    });

    const server = app.listen(PORT, () => logger.info(`🚀 Stock Service running on http://localhost:${PORT}`));

    ShutdownManager.register('HTTP Server', async () => { return new Promise((resolve) => server.close(() => resolve())); });
    ShutdownManager.register('MongoDB', async () => { await mongoose.connection.close(); });
    ShutdownManager.register('Redis', async () => { await redisClient.quit(); });
    ShutdownManager.register('RabbitMQ', async () => { await channel.close(); });
    ShutdownManager.listen(logger);

  } catch (err) {
    logger.error('Failed to start stock service:', (err as Error).message);
  }
};

start();
