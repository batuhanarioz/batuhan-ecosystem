import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { env } from './config/env';
import { connectQueue } from './queue/rabbitmq';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*', // For demo purposes, allow all
  }
});

const PORT = env.PORT;

io.on('connection', (socket) => {
  console.log('🔌 Dashboard connected via WebSocket');
});

const start = async () => {
  try {
    const channel = await connectQueue();

    // Listen for Stock updates via the unified queue
    channel.consume('notification_service_stock_updates', (msg) => {
      if (msg) {
        const data = JSON.parse(msg.content.toString());
        const { event, orderId, reason } = data;

        if (event === 'STOCK_RESERVED') {
            console.log(`🔔 Notifying: Order ${orderId} Confirmed`);
            io.emit('notification', {
              type: 'SUCCESS',
              title: 'Order Confirmed!',
              message: `Your order ${orderId.substring(0, 8)}... has been approved.`,
              orderId
            });
        } else if (event === 'STOCK_NOT_AVAILABLE') {
            console.log(`🔔 Notifying: Order ${orderId} Failed - ${reason}`);
            io.emit('notification', {
              type: 'ERROR',
              title: 'Order Failed',
              message: `Stock unavailable for order ${orderId.substring(0, 8)}...`,
              orderId,
              reason
            });
        }
        
        channel.ack(msg);
      }
    });

    httpServer.listen(PORT, () => {
      console.log(`🚀 Notification Service running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('❌ Failed to start Notification Service:', error);
  }
};

start();
