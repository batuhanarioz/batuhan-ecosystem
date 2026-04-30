import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { createProxyMiddleware } from 'http-proxy-middleware';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import axios from 'axios';
import http from 'http';
import { Server } from 'socket.io';
import amqp from 'amqplib';
import { createLogger, correlationMiddleware, correlationStore, ShutdownManager, setupMetrics } from '@batuhan/common';
import { createBreaker } from './utils/circuitBreaker';
import { setupSwagger } from './swagger';

dotenv.config();

const logger = createLogger('api-gateway');
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

const PORT = process.env.PORT || 9999;

app.use(cors());
app.use(correlationMiddleware);
app.use(express.static('public'));

// --- Observability & Metrics ---
setupMetrics(app as any, 'api-gateway');

// --- Swagger Documentation ---
setupSwagger(app);

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests',
});
app.use(limiter);

// --- WebSocket & RabbitMQ Bridge ---

async function setupRabbitMQBridge() {
  try {
    const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://user:password@localhost:5672');
    const channel = await connection.createChannel();

    await channel.assertExchange('order_events', 'fanout', { durable: true });
    await channel.assertExchange('stock_events', 'fanout', { durable: true });
    await channel.assertExchange('payment_events', 'fanout', { durable: true });

    const q = await channel.assertQueue('gateway_websocket_bridge', { exclusive: true });

    await channel.bindQueue(q.queue, 'order_events', '');
    await channel.bindQueue(q.queue, 'stock_events', '');
    await channel.bindQueue(q.queue, 'payment_events', '');

    await channel.consume(q.queue, (msg: any) => {
      if (msg) {
        const data = JSON.parse(msg.content.toString());
        logger.info(`🔀 Bridging RabbitMQ event to WebSocket: ${data.event}`);
        io.emit('batuhan_update', data);
        channel.ack(msg);
      }
    });

    logger.info('🔗 RabbitMQ to WebSocket Bridge operational.');

    // Register RabbitMQ for Graceful Shutdown
    ShutdownManager.register('Gateway RabbitMQ', async () => {
      await channel.close();
      await connection.close();
    });

  } catch (err) {
    logger.error('Failed to setup RabbitMQ Bridge:', (err as Error).message);
  }
}

setupRabbitMQBridge();

io.on('connection', (socket) => {
  logger.info(`🔌 Dashboard connected: ${socket.id}`);
});

// --- Circuit Breakers ---

const authBreaker = createBreaker(async (token: string) => {
  return axios.post(`${process.env.AUTH_SERVICE_URL}/verify`, { token });
}, 'Auth Service');

const orderHealthBreaker = createBreaker(async () => {
  return axios.get('http://localhost:3001/health');
}, 'Order Service');

const stockHealthBreaker = createBreaker(async () => {
  return axios.get('http://localhost:3002/health');
}, 'Stock Service');

const searchHealthBreaker = createBreaker(async () => {
  return axios.get('http://localhost:3004/health');
}, 'Search Service');

// 🔐 Auth Guard with Circuit Breaker
const authGuard = async (req: Request, res: Response, next: NextFunction) => {
  // Path bazlı kontrol (Query stringlerden etkilenmez)
  const path = req.path;
  if (!path.startsWith('/orders') && !path.startsWith('/stocks') && !path.startsWith('/search')) {
    return next();
  }

  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Authentication required' });

  try {
    const response: any = await authBreaker.fire(token);
    if (response.status === 503) return res.status(503).json(response);

    if (response.data?.valid) {
      (req as any).user = response.data.user;
      next();
    } else {
      res.status(401).json({ message: 'Invalid token' });
    }
  } catch (err: any) {
    logger.error(`Auth Breaker Failed: ${err.message}`);
    res.status(503).json({ message: 'Auth Service unavailable' });
  }
};

// --- Proxy Options ---
const proxyOptions = {
  changeOrigin: true,
  on: {
    proxyReq: (proxyReq: any, req: any, res: any) => {
      const correlationId = correlationStore.getStore();
      if (correlationId) proxyReq.setHeader('x-correlation-id', correlationId);
      logger.info(`Routing request to: ${req.url}`);
    }
  }
};

// --- Routes ---

/**
 * @swagger
 * components:
 *   schemas:
 *     LoginRequest:
 *       type: object
 *       required: [email, password]
 *       properties:
 *         email: { type: string, example: "admin@batuhan.com" }
 *         password: { type: string, example: "password" }
 *     OrderRequest:
 *       type: object
 *       required: [productId, quantity, totalAmount]
 *       properties:
 *         productId: { type: string, example: "PRO-740X" }
 *         quantity: { type: number, example: 1 }
 *         totalAmount: { type: number, example: 250 }
 */

/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: User Login
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 * /auth/register:
 *   post:
 *     summary: User Registration
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 */
app.use('/auth', createProxyMiddleware({
  ...proxyOptions,
  target: 'http://localhost:3005',
  pathRewrite: { '^/auth': '' },
}));

app.use(authGuard);

/**
 * @swagger
 * /orders:
 *   get:
 *     summary: Get all orders
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *   post:
 *     summary: Create a new order (Saga Start)
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/OrderRequest'
 */
app.use(createProxyMiddleware({
  pathFilter: '/orders',
  target: 'http://localhost:3001',
  ...proxyOptions
}));

/**
 * @swagger
 * /stocks:
 *   get:
 *     summary: Get all stocks
 *     tags: [Stocks]
 */
app.use(createProxyMiddleware({
  pathFilter: '/stocks',
  target: 'http://localhost:3002',
  ...proxyOptions
}));

/**
 * @swagger
 * /search:
 *   get:
 *     summary: Search products
 *     tags: [Search]
 */
app.use(createProxyMiddleware({
  pathFilter: '/search',
  target: 'http://localhost:3004',
  ...proxyOptions
}));

server.listen(PORT, () => {
  logger.info(`🚀 Resilience Hub Gateway running on http://localhost:${PORT}`);
});

// --- Graceful Shutdown Registration ---

ShutdownManager.register('Gateway HTTP Server & WebSockets', async () => {
  return new Promise<void>((resolve) => server.close(() => resolve()));
});

ShutdownManager.listen(logger);
