import 'dotenv/config';
import Fastify from 'fastify';
import fastifyWebsocket from '@fastify/websocket';
import fastifyCors from '@fastify/cors';
import { initializeDatabase, closeDatabase } from './db/index.js';
import ordersRoutes from './routes/orders.js';
import { orderWorker } from './queue/worker.js';
import pino from 'pino';

const logger = pino({
    transport: process.env.NODE_ENV === 'development' ? {
        target: 'pino-pretty',
        options: {
            colorize: true,
            translateTime: 'HH:MM:ss Z',
            ignore: 'pid,hostname',
        },
    } : undefined,
});

const PORT = parseInt(process.env.PORT || '3000');
const HOST = process.env.HOST || '0.0.0.0';

// Create Fastify instance
const fastify = Fastify({
    logger,
    requestIdHeader: 'x-request-id',
    requestIdLogLabel: 'reqId',
});

// Register plugins
await fastify.register(fastifyCors, {
    origin: true, // Allow all origins in development
    credentials: true,
});

await fastify.register(fastifyWebsocket, {
    options: {
        maxPayload: 1048576, // 1MB
    },
});

// Health check endpoint
fastify.get('/health', async () => {
    return {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
    };
});

// Register routes
await fastify.register(ordersRoutes, { prefix: '/api/orders' });

// Error handler
fastify.setErrorHandler((error, request, reply) => {
    fastify.log.error({ error, reqId: request.id }, 'Request error');

    reply.status(error.statusCode || 500).send({
        error: error.message || 'Internal Server Error',
        statusCode: error.statusCode || 500,
    });
});

// Graceful shutdown handler
async function gracefulShutdown(signal: string) {
    logger.info({ signal }, 'Received shutdown signal');

    try {
        // Close worker
        logger.info('Closing order worker...');
        await orderWorker.close();

        // Close Fastify server
        logger.info('Closing HTTP server...');
        await fastify.close();

        // Close database
        logger.info('Closing database connection...');
        await closeDatabase();

        logger.info('Graceful shutdown completed');
        process.exit(0);
    } catch (error) {
        logger.error({ error }, 'Error during shutdown');
        process.exit(1);
    }
}

// Register shutdown handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start server
async function start() {
    try {
        // Initialize database
        logger.info('Initializing database...');
        await initializeDatabase();

        // Start server
        await fastify.listen({ port: PORT, host: HOST });

        logger.info(`Server listening on http://${HOST}:${PORT}`);
        logger.info('Order execution engine ready');
    } catch (error) {
        logger.error({ error }, 'Failed to start server');
        process.exit(1);
    }
}

start();
