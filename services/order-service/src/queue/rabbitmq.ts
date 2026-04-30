import amqp, { Channel, ChannelModel } from 'amqplib';
import { env } from '../config/env';

let channel: Channel;
let connection: ChannelModel;

export const connectQueue = async () => {
    try {
        const rabbitmqUrl = env.RABBITMQ_URL;
        connection = await amqp.connect(rabbitmqUrl);
        channel = await connection.createChannel();

        await channel.assertExchange('order_events', 'fanout', { durable: true });
        await channel.assertExchange('stock_events', 'fanout', { durable: true });
        await channel.assertExchange('payment_events', 'fanout', { durable: true });

        const q = await channel.assertQueue('order_service_stock_updates', { exclusive: false });
        await channel.bindQueue(q.queue, 'stock_events', '');

        console.log('✅ Connected to RabbitMQ (Exchanges: order_events, stock_events, payment_events)');
        return channel;
    } catch (error) {
        console.error('❌ RabbitMQ Connection Error:', error);
        throw error;
    }
};

export const sendToQueue = async (exchange: string, data: any) => {
    try {
        if (!channel) {
            await connectQueue();
        }
        channel.publish(exchange, '', Buffer.from(JSON.stringify(data)));
        console.log(`[x] Published to ${exchange}:`, data);
    } catch (error) {
        console.error('❌ Error publishing to exchange:', error);
    }
};