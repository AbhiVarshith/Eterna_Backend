import { describe, it, expect } from 'vitest';
import { MockDexRouter } from '../../src/dex/mock-router';
import { DexRouter } from '../../src/dex/router';
import { DexName } from '../../src/types/dex';

describe('DEX Router', () => {
    const mockRouter = new MockDexRouter();
    const dexRouter = new DexRouter(0.01); // 1% slippage tolerance

    describe('MockDexRouter', () => {
        it('should fetch Raydium quote with realistic values', async () => {
            const quote = await mockRouter.getRaydiumQuote('SOL', 'USDC', 1);

            expect(quote.dex).toBe(DexName.RAYDIUM);
            expect(quote.price).toBeGreaterThan(0);
            expect(quote.outputAmount).toBeGreaterThan(0);
            expect(quote.fee).toBe(0.003); // 0.3% fee
            expect(quote.timestamp).toBeDefined();
        });

        it('should fetch Meteora quote with realistic values', async () => {
            const quote = await mockRouter.getMeteorQuote('SOL', 'USDC', 1);

            expect(quote.dex).toBe(DexName.METEORA);
            expect(quote.price).toBeGreaterThan(0);
            expect(quote.outputAmount).toBeGreaterThan(0);
            expect(quote.fee).toBe(0.002); // 0.2% fee
            expect(quote.timestamp).toBeDefined();
        });

        it('should simulate swap execution with tx hash', async () => {
            const result = await mockRouter.executeSwap(
                DexName.RAYDIUM,
                'SOL',
                'USDC',
                1,
                100
            );

            expect(result.txHash).toMatch(/^0x[a-f0-9]{64}$/);
            expect(result.executedPrice).toBeGreaterThan(0);
            expect(result.slippage).toBeGreaterThanOrEqual(0);
            expect(result.slippage).toBeLessThanOrEqual(0.01);
            expect(result.gasFee).toBeGreaterThan(0);
        });
    });

    describe('DexRouter - Price Comparison', () => {
        it('should fetch quotes from both DEXs in parallel', async () => {
            const startTime = Date.now();
            const { raydiumQuote, meteoraQuote } = await dexRouter.getQuotes(
                'SOL',
                'USDC',
                1
            );
            const endTime = Date.now();

            expect(raydiumQuote).toBeDefined();
            expect(meteoraQuote).toBeDefined();

            // Should complete in ~200ms (parallel) not ~400ms (sequential)
            expect(endTime - startTime).toBeLessThan(500);
        });

        it('should select DEX with better output amount', async () => {
            const { raydiumQuote, meteoraQuote } = await dexRouter.getQuotes(
                'SOL',
                'USDC',
                1
            );

            const decision = dexRouter.selectBestDex(raydiumQuote, meteoraQuote);

            const betterQuote =
                raydiumQuote.outputAmount >= meteoraQuote.outputAmount
                    ? raydiumQuote
                    : meteoraQuote;

            expect(decision.selectedDex).toBe(betterQuote.dex);
            expect(decision.reason).toBeDefined();
            expect(decision.priceDifference).toBeGreaterThanOrEqual(0);
        });

        it('should include routing decision details', async () => {
            const { raydiumQuote, meteoraQuote } = await dexRouter.getQuotes(
                'SOL',
                'USDC',
                1
            );

            const decision = dexRouter.selectBestDex(raydiumQuote, meteoraQuote);

            expect(decision.raydiumQuote).toEqual(raydiumQuote);
            expect(decision.meteoraQuote).toEqual(meteoraQuote);
            expect(decision.timestamp).toBeDefined();
        });
    });

    describe('DexRouter - End-to-End Routing', () => {
        it('should route and execute order successfully', async () => {
            const result = await dexRouter.routeAndExecute('SOL', 'USDC', 1);

            expect(result.routingDecision).toBeDefined();
            expect(result.routingDecision.selectedDex).toBeDefined();
            expect(result.executionResult).toBeDefined();
            expect(result.executionResult.txHash).toMatch(/^0x[a-f0-9]{64}$/);
        });

        it('should respect slippage tolerance', async () => {
            const result = await dexRouter.routeAndExecute('SOL', 'USDC', 1);

            // Slippage should be within tolerance (1%)
            expect(result.executionResult.slippage).toBeLessThanOrEqual(0.01);
        });
    });
});
