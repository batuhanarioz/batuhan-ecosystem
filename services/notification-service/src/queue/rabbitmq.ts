import amqp, { Channel, ChannelModel } from 'amqplib';
import { env } from '../config/env';

export const connectQueue = async () => {
    try {
        const rabbitmqUrl = env.RABBITMQ_URL;
        const connection: ChannelModel = await amqp.connect(rabbitmqUrl);
        const channel: Channel = await connection.createChannel();

        await channel.assertExchange('stock_events', 'fanout', { durable: true });
        const q = await channel.assertQueue('notification_service_stock_updates', { exclusive: false });
        await channel.bindQueue(q.queue, 'stock_events', '');

        console.log('✅ Notification Service connected to RabbitMQ (Exchange: stock_events)');
        return channel;
    } catch (error) {
        console.error('❌ RabbitMQ Connection Error:', error);
        throw error;
    }
};
