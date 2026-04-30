import { PrismaClient } from '@prisma/client';
import { sendToQueue } from './rabbitmq';
import { createLogger } from '@nexus/common';

const prisma = new PrismaClient();
const logger = createLogger('order-outbox-worker');

export async function processOutbox() {
  try {
    // 1. Find unprocessed messages
    // Note: accessing .outbox model
    const outboxModel = (prisma as any).outbox;
    
    if (!outboxModel) {
        logger.error('❌ Prisma Outbox model not found. Check if npx prisma generate was successful.');
        return;
    }

    const messages = await outboxModel.findMany({
      where: { processed: false },
      take: 10,
      orderBy: { createdAt: 'asc' }
    });

    if (messages.length === 0) return;

    logger.info(`🔄 Processing ${messages.length} outbox messages...`);

    for (const msg of messages) {
      try {
        // 2. Publish to RabbitMQ
        await sendToQueue('order_events', msg.payload as any);
        
        // 3. Mark as processed
        await outboxModel.update({
          where: { id: msg.id },
          data: { processed: true }
        });

        logger.info(`✅ Successfully published outbox message: ${msg.id}`);
      } catch (publishError) {
        logger.error(`❌ Failed to publish outbox message ${msg.id}: ${(publishError as Error).message}`);
      }
    }
  } catch (err) {
    logger.error(`Outbox worker error: ${(err as Error).message}`);
  }
}

export function startOutboxWorker() {
  logger.info('🚀 Outbox Worker started...');
  setInterval(processOutbox, 5000); // Check every 5 seconds
}
