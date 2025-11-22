import { Queue, QueueOptions } from 'bullmq';
import Redis from 'ioredis';
import pino from 'pino';

const logger = pino({ name: 'queue' });

// Redis connection
const connection = new Redis({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: null,
});

connection.on('error', (err) => {
    logger.error({ err }, 'Redis connection error');
});

connection.on('connect', () => {
    logger.info('Redis connected');
});

// Queue options
const queueOptions: QueueOptions = {
    connection,
    defaultJobOptions: {
        attempts: parseInt(process.env.MAX_RETRY_ATTEMPTS || '3'),
        backoff: {
            type: 'exponential',
            delay: 1000, // Start with 1 second
        },
        removeOnComplete: {
            count: 1000, // Keep last 1000 completed jobs
            age: 24 * 3600, // Keep for 24 hours
        },
        removeOnFail: {
            count: 5000, // Keep last 5000 failed jobs for debugging
        },
    },
};

// Create order processing queue
export const orderQueue = new Queue('order-processing', queueOptions);

// Queue event handlers
orderQueue.on('error', (err) => {
    logger.error({ err }, 'Queue error');
});

orderQueue.on('waiting', (job) => {
    logger.debug({ jobId: job.id }, 'Job waiting');
});

orderQueue.on('active', (job) => {
    logger.info({ jobId: job.id }, 'Job active');
});

orderQueue.on('completed', (job) => {
    logger.info({ jobId: job.id }, 'Job completed');
});

orderQueue.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Job failed');
});

/**
 * Add an order to the processing queue
 */
export async function enqueueOrder(orderId: string): Promise<void> {
    logger.info({ orderId }, 'Enqueueing order');

    await orderQueue.add(
        'process-order',
        { orderId },
        {
            jobId: orderId, // Use orderId as jobId for easy tracking
        }
    );

    logger.info({ orderId }, 'Order enqueued successfully');
}

/**
 * Get queue metrics
 */
export async function getQueueMetrics() {
    const [waiting, active, completed, failed] = await Promise.all([
        orderQueue.getWaitingCount(),
        orderQueue.getActiveCount(),
        orderQueue.getCompletedCount(),
        orderQueue.getFailedCount(),
    ]);

    return {
        waiting,
        active,
        completed,
        failed,
    };
}

export { connection as redisConnection };
