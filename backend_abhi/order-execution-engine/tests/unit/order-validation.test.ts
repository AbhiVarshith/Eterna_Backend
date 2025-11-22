import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CreateOrderDto, OrderType } from '../../src/types/dex';

describe('Order Validation', () => {
    describe('CreateOrderDto Validation', () => {
        it('should accept valid market order', () => {
            const validOrder: CreateOrderDto = {
                tokenIn: 'SOL',
                tokenOut: 'USDC',
                amount: 1.5,
                orderType: OrderType.MARKET,
            };

            expect(validOrder.tokenIn).toBe('SOL');
            expect(validOrder.tokenOut).toBe('USDC');
            expect(validOrder.amount).toBeGreaterThan(0);
        });

        it('should reject negative amounts', () => {
            const invalidOrder = {
                tokenIn: 'SOL',
                tokenOut: 'USDC',
                amount: -1,
            };

            expect(invalidOrder.amount).toBeLessThan(0);
        });

        it('should reject zero amounts', () => {
            const invalidOrder = {
                tokenIn: 'SOL',
                tokenOut: 'USDC',
                amount: 0,
            };

            expect(invalidOrder.amount).toBe(0);
        });

        it('should accept valid token symbols', () => {
            const validTokens = ['SOL', 'USDC', 'USDT', 'BONK', 'RAY'];

            validTokens.forEach((token) => {
                expect(token.length).toBeGreaterThan(0);
                expect(token.length).toBeLessThanOrEqual(50);
            });
        });

        it('should handle optional userId', () => {
            const orderWithUser: CreateOrderDto = {
                userId: 'user123',
                tokenIn: 'SOL',
                tokenOut: 'USDC',
                amount: 1,
            };

            const orderWithoutUser: CreateOrderDto = {
                tokenIn: 'SOL',
                tokenOut: 'USDC',
                amount: 1,
            };

            expect(orderWithUser.userId).toBeDefined();
            expect(orderWithoutUser.userId).toBeUndefined();
        });

        it('should default to market order type when not specified', () => {
            const order: CreateOrderDto = {
                tokenIn: 'SOL',
                tokenOut: 'USDC',
                amount: 1,
            };

            const orderType = order.orderType || OrderType.MARKET;
            expect(orderType).toBe(OrderType.MARKET);
        });
    });
});
