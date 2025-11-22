import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { wsManager } from '../../src/websocket/manager';
import { OrderStatus } from '../../src/types/dex';

describe('WebSocket Lifecycle', () => {
    let wss: WebSocketServer;
    const PORT = 8080;

    beforeAll((done) => {
        wss = new WebSocketServer({ port: PORT });
        wss.on('listening', done);
    });

    afterAll(async () => {
        await new Promise<void>((resolve) => {
            wss.close(() => resolve());
        });
    });

    describe('Connection Management', () => {
        it('should register WebSocket connection', (done) => {
            const ws = new WebSocket(`ws://localhost:${PORT}`);
            const orderId = 'test-order-123';

            ws.on('open', () => {
                wsManager.register(orderId, ws);

                const count = wsManager.getConnectionCount(orderId);
                expect(count).toBe(1);

                ws.close();
            });

            ws.on('close', () => {
                // Should auto-unregister on close
                const count = wsManager.getConnectionCount(orderId);
                expect(count).toBe(0);
                done();
            });
        });

        it('should handle multiple connections for same order', (done) => {
            const orderId = 'test-order-multi';
            const ws1 = new WebSocket(`ws://localhost:${PORT}`);
            const ws2 = new WebSocket(`ws://localhost:${PORT}`);

            let openCount = 0;

            const onOpen = () => {
                openCount++;

                if (openCount === 1) {
                    wsManager.register(orderId, ws1);
                } else if (openCount === 2) {
                    wsManager.register(orderId, ws2);

                    const count = wsManager.getConnectionCount(orderId);
                    expect(count).toBe(2);

                    ws1.close();
                    ws2.close();
                    done();
                }
            };

            ws1.on('open', onOpen);
            ws2.on('open', onOpen);
        });
    });

    describe('Status Broadcasting', () => {
        it('should broadcast status update to connected clients', (done) => {
            const orderId = 'test-broadcast';
            const ws = new WebSocket(`ws://localhost:${PORT}`);

            ws.on('open', () => {
                wsManager.register(orderId, ws);

                // Broadcast status update
                wsManager.broadcast(orderId, {
                    orderId,
                    status: OrderStatus.ROUTING,
                    timestamp: Date.now(),
                    details: { message: 'Comparing DEX prices' },
                });
            });

            ws.on('message', (data) => {
                const message = JSON.parse(data.toString());

                expect(message.orderId).toBe(orderId);
                expect(message.status).toBe(OrderStatus.ROUTING);
                expect(message.timestamp).toBeDefined();
                expect(message.details).toBeDefined();

                ws.close();
                done();
            });
        });

        it('should broadcast to all connections for an order', (done) => {
            const orderId = 'test-multi-broadcast';
            const ws1 = new WebSocket(`ws://localhost:${PORT}`);
            const ws2 = new WebSocket(`ws://localhost:${PORT}`);

            let receivedCount = 0;
            let openCount = 0;

            const onMessage = () => {
                receivedCount++;

                if (receivedCount === 2) {
                    ws1.close();
                    ws2.close();
                    done();
                }
            };

            const onOpen = () => {
                openCount++;

                if (openCount === 1) {
                    wsManager.register(orderId, ws1);
                } else if (openCount === 2) {
                    wsManager.register(orderId, ws2);

                    // Broadcast to both
                    wsManager.broadcast(orderId, {
                        orderId,
                        status: OrderStatus.CONFIRMED,
                        timestamp: Date.now(),
                        details: { txHash: '0xabc123' },
                    });
                }
            };

            ws1.on('open', onOpen);
            ws2.on('open', onOpen);
            ws1.on('message', onMessage);
            ws2.on('message', onMessage);
        });
    });

    describe('Cleanup', () => {
        it('should cleanup connections on error', (done) => {
            const orderId = 'test-error-cleanup';
            const ws = new WebSocket(`ws://localhost:${PORT}`);

            ws.on('open', () => {
                wsManager.register(orderId, ws);

                expect(wsManager.getConnectionCount(orderId)).toBe(1);

                // Force an error
                ws.emit('error', new Error('Test error'));
            });

            setTimeout(() => {
                const count = wsManager.getConnectionCount(orderId);
                expect(count).toBe(0);
                done();
            }, 100);
        });
    });
});
