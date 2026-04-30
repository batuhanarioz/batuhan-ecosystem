import amqp, { Channel, ChannelModel } from 'amqplib';
import { env } from '../config/env';

export const connectQueue = async () => {
    try {
        const rabbitmqUrl = env.RABBITMQ_URL;
        const connection: ChannelModel = await amqp.connect(rabbitmqUrl);
        const channel: Channel = await connection.createChannel();

        await channel.assertExchange('order_events', 'fanout', { durable: true });
        await channel.assertExchange('stock_events', 'fanout', { durable: true });
        
        // Queue for new orders
        const qOrders = await channel.assertQueue('search_service_orders', { exclusive: false });
        await channel.bindQueue(qOrders.queue, 'order_events', '');

        // Queue for stock updates
        const qStock = await channel.assertQueue('search_service_stock_updates', { exclusive: false });
        await channel.bindQueue(qStock.queue, 'stock_events', '');

        console.log('✅ Search Service connected to RabbitMQ (Exchanges: order_events, stock_events)');
        return channel;
    } catch (error) {
        console.error('❌ RabbitMQ Connection Error:', error);
        throw error;
    }
};
