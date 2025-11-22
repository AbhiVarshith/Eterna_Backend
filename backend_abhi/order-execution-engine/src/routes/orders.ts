import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { orderService } from '../services/order-service.js';
import { enqueueOrder, getQueueMetrics } from '../queue/index.js';
import { wsManager } from '../websocket/manager.js';
import { OrderType } from '../types/dex.js';

// Validation schema for order creation
const createOrderSchema = z.object({
    userId: z.string().optional(),
    tokenIn: z.string().min(1).max(50),
    tokenOut: z.string().min(1).max(50),
    amount: z.number().positive(),
    orderType: z.nativeEnum(OrderType).optional().default(OrderType.MARKET),
});

const ordersRoutes: FastifyPluginAsync = async (fastify) => {
    /**
     * POST /api/orders/execute
     * Create and execute an order with WebSocket upgrade for status updates
     */
    fastify.post('/execute', {
        schema: {
            body: {
                type: 'object',
                required: ['tokenIn', 'tokenOut', 'amount'],
                properties: {
                    userId: { type: 'string' },
                    tokenIn: { type: 'string' },
                    tokenOut: { type: 'string' },
                    amount: { type: 'number' },
                    orderType: { type: 'string', enum: ['market', 'limit', 'sniper'] },
                },
            },
        },
        websocket: true,
    }, async (connection, request) => {
        const { socket } = connection;

        try {
            // Validate request body
            const body = createOrderSchema.parse(request.body);

            fastify.log.info({ body }, 'Received order execution request');

            // Create order in database
            const order = await orderService.createOrder(body);

            // Register WebSocket for this order
            wsManager.register(order.id, socket);

            // Send orderId to client immediately
            socket.send(JSON.stringify({
                type: 'order_created',
                orderId: order.id,
                timestamp: Date.now(),
            }));

            // Enqueue order for processing
            await enqueueOrder(order.id);

            fastify.log.info({ orderId: order.id }, 'Order created and enqueued');

        } catch (error: any) {
            fastify.log.error({ error: error.message }, 'Failed to create order');

            socket.send(JSON.stringify({
                type: 'error',
                error: error.message,
                timestamp: Date.now(),
            }));

            socket.close();
        }
    });

    /**
     * GET /api/orders/:orderId
     * Get order details by ID
     */
    fastify.get('/:orderId', {
        schema: {
            params: {
                type: 'object',
                required: ['orderId'],
                properties: {
                    orderId: { type: 'string' },
                },
            },
        },
    }, async (request, reply) => {
        const { orderId } = request.params as { orderId: string };

        const order = await orderService.getOrder(orderId);

        if (!order) {
            return reply.code(404).send({ error: 'Order not found' });
        }

        return order;
    });

    /**
     * GET /api/orders
     * List recent orders
     */
    fastify.get('/', {
        schema: {
            querystring: {
                type: 'object',
                properties: {
                    limit: { type: 'number', default: 50, minimum: 1, maximum: 100 },
                    status: { type: 'string' },
                },
            },
        },
    }, async (request) => {
        const { limit, status } = request.query as { limit?: number; status?: string };

        if (status) {
            const orders = await orderService.getOrdersByStatus(status as any);
            return { orders: orders.slice(0, limit || 50) };
        }

        const orders = await orderService.getRecentOrders(limit || 50);
        return { orders };
    });

    /**
     * GET /api/orders/metrics
     * Get queue metrics
     */
    fastify.get('/metrics', async () => {
        const queueMetrics = await getQueueMetrics();
        const totalConnections = wsManager.getTotalConnections();

        return {
            queue: queueMetrics,
            websocket: {
                totalConnections,
            },
        };
    });
};

export default ordersRoutes;
