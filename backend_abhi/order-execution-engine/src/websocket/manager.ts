import { OrderStatusUpdate } from '../types/dex.js';
import { WebSocket } from 'ws';
import pino from 'pino';

const logger = pino({ name: 'websocket-manager' });

class WebSocketManager {
    // Map of orderId to Set of WebSocket connections
    private connections: Map<string, Set<WebSocket>> = new Map();

    /**
     * Register a WebSocket connection for an order
     */
    register(orderId: string, ws: WebSocket): void {
        logger.info({ orderId }, 'Registering WebSocket connection');

        if (!this.connections.has(orderId)) {
            this.connections.set(orderId, new Set());
        }

        this.connections.get(orderId)!.add(ws);

        // Set up cleanup on close
        ws.on('close', () => {
            this.unregister(orderId, ws);
        });

        ws.on('error', (err) => {
            logger.error({ orderId, err }, 'WebSocket error');
            this.unregister(orderId, ws);
        });

        logger.info(
            { orderId, connectionCount: this.connections.get(orderId)!.size },
            'WebSocket registered'
        );
    }

    /**
     * Unregister a WebSocket connection
     */
    unregister(orderId: string, ws: WebSocket): void {
        const connections = this.connections.get(orderId);
        if (connections) {
            connections.delete(ws);

            if (connections.size === 0) {
                this.connections.delete(orderId);
                logger.info({ orderId }, 'All WebSocket connections closed for order');
            } else {
                logger.info(
                    { orderId, remainingConnections: connections.size },
                    'WebSocket connection unregistered'
                );
            }
        }
    }

    /**
     * Broadcast status update to all connections for an order
     */
    broadcast(orderId: string, update: OrderStatusUpdate): void {
        const connections = this.connections.get(orderId);

        if (!connections || connections.size === 0) {
            logger.debug({ orderId }, 'No WebSocket connections to broadcast to');
            return;
        }

        const message = JSON.stringify(update);

        logger.info(
            { orderId, status: update.status, connectionCount: connections.size },
            'Broadcasting status update'
        );

        connections.forEach((ws) => {
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(message);
            } else {
                logger.warn({ orderId }, 'WebSocket not in OPEN state, removing');
                this.unregister(orderId, ws);
            }
        });
    }

    /**
     * Get number of active connections for an order
     */
    getConnectionCount(orderId: string): number {
        return this.connections.get(orderId)?.size || 0;
    }

    /**
     * Get total number of active connections
     */
    getTotalConnections(): number {
        let total = 0;
        this.connections.forEach((connections) => {
            total += connections.size;
        });
        return total;
    }

    /**
     * Close all connections for an order
     */
    closeAll(orderId: string): void {
        const connections = this.connections.get(orderId);
        if (connections) {
            connections.forEach((ws) => {
                ws.close();
            });
            this.connections.delete(orderId);
            logger.info({ orderId }, 'All WebSocket connections closed');
        }
    }
}

export const wsManager = new WebSocketManager();
