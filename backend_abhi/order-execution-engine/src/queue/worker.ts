import { Worker, Job } from 'bullmq';
import { redisConnection } from './index.js';
import { orderService } from '../services/order-service.js';
import { dexRouter } from '../dex/router.js';
import { OrderStatus } from '../types/dex.js';
import { wsManager } from '../websocket/manager.js';
import pino from 'pino';

const logger = pino({ name: 'order-worker' });

const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT_ORDERS || '10');
const MAX_RETRY = parseInt(process.env.MAX_RETRY_ATTEMPTS || '3');

interface OrderJob {
    orderId: string;
}

/**
 * Process an order through its lifecycle
 */
async function processOrder(job: Job<OrderJob>): Promise<void> {
    const { orderId } = job.data;

    logger.info({ orderId, attempt: job.attemptsMade }, 'Processing order');

    try {
        // Step 1: PENDING → ROUTING
        await updateStatus(orderId, OrderStatus.PENDING, {
            message: 'Order received and queued',
        });

        const order = await orderService.getOrder(orderId);
        if (!order) {
            throw new Error(`Order ${orderId} not found`);
        }

        // Step 2: ROUTING - Fetch quotes from DEXs
        await updateStatus(orderId, OrderStatus.ROUTING, {
            message: 'Comparing DEX prices',
        });

        const { routingDecision, executionResult } = await dexRouter.routeAndExecute(
            order.tokenIn,
            order.tokenOut,
            order.amount
        );

        // Step 3: BUILDING - Transaction creation (simulated in mock)
        await updateStatus(orderId, OrderStatus.BUILDING, {
            message: 'Creating transaction',
            dex: routingDecision.selectedDex,
            price: routingDecision.raydiumQuote.price,
            routingDecision,
        });

        // Small delay to simulate transaction building
        await new Promise((resolve) => setTimeout(resolve, 500));

        // Step 4: SUBMITTED - Transaction sent to network
        await updateStatus(orderId, OrderStatus.SUBMITTED, {
            message: 'Transaction sent to network',
            dex: routingDecision.selectedDex,
        });

        // Step 5: CONFIRMED - Transaction successful
        await updateStatus(orderId, OrderStatus.CONFIRMED, {
            message: 'Transaction confirmed',
            txHash: executionResult.txHash,
            price: executionResult.executedPrice,
            routingDecision,
            ...executionResult,
        });

        logger.info(
            {
                orderId,
                dex: routingDecision.selectedDex,
                txHash: executionResult.txHash,
                executedPrice: executionResult.executedPrice,
            },
            'Order processed successfully'
        );
    } catch (error: any) {
        logger.error({ orderId, error: error.message, attempt: job.attemptsMade }, 'Order processing failed');

        const retryCount = await orderService.incrementRetryCount(orderId);

        // Check if we should retry
        if (retryCount < MAX_RETRY) {
            logger.info({ orderId, retryCount, maxRetry: MAX_RETRY }, 'Will retry order');
            throw error; // Let BullMQ handle the retry
        } else {
            // Max retries reached, mark as failed
            await updateStatus(orderId, OrderStatus.FAILED, {
                error: error.message,
                message: `Order failed after ${MAX_RETRY} attempts`,
            });

            logger.error(
                { orderId, retryCount, error: error.message },
                'Order failed after max retries'
            );
        }
    }
}

/**
 * Update order status and broadcast via WebSocket
 */
async function updateStatus(
    orderId: string,
    status: OrderStatus,
    details: Record<string, any>
): Promise<void> {
    // Update database
    await orderService.updateOrderStatus(orderId, status, details);

    // Broadcast to WebSocket clients
    wsManager.broadcast(orderId, {
        orderId,
        status,
        timestamp: Date.now(),
        details,
    });
}

// Create worker
export const orderWorker = new Worker<OrderJob>(
    'order-processing',
    processOrder,
    {
        connection: redisConnection,
        concurrency: MAX_CONCURRENT,
        limiter: {
            max: parseInt(process.env.ORDERS_PER_MINUTE || '100'),
            duration: 60000, // 1 minute
        },
    }
);

// Worker event handlers
orderWorker.on('completed', (job) => {
    logger.info({ jobId: job.id, orderId: job.data.orderId }, 'Worker completed job');
});

orderWorker.on('failed', (job, err) => {
    logger.error(
        { jobId: job?.id, orderId: job?.data.orderId, err },
        'Worker job failed'
    );
});

orderWorker.on('error', (err) => {
    logger.error({ err }, 'Worker error');
});

logger.info({ concurrency: MAX_CONCURRENT }, 'Order worker started');
