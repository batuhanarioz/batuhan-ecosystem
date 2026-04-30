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

        const q = await channel.assertQueue('stock_service_orders', { exclusive: false });
        await channel.bindQueue(q.queue, 'order_events', '');

        console.log('✅ Stock Service connected to RabbitMQ (Exchanges: order_events, stock_events)');
        return channel;
    } catch (error) {
        console.error('❌ RabbitMQ Connection Error:', error);
        throw error;
    }
};

export const getChannel = () => channel;