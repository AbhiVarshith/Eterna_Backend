import { DexName, DexQuote } from '../types/dex.js';
import pino from 'pino';

const logger = pino({ name: 'mock-dex-router' });

// Configuration from environment
const MOCK_QUOTE_DELAY_MS = parseInt(process.env.MOCK_QUOTE_DELAY_MS || '200');
const MOCK_EXECUTION_MIN_MS = parseInt(process.env.MOCK_EXECUTION_MIN_MS || '2000');
const MOCK_EXECUTION_MAX_MS = parseInt(process.env.MOCK_EXECUTION_MAX_MS || '3000');

// Helper to simulate network delay
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Generate mock transaction hash
function generateMockTxHash(): string {
    return (
        '0x' +
        Array.from({ length: 64 }, () =>
            Math.floor(Math.random() * 16).toString(16)
        ).join('')
    );
}

// Base price lookup for common token pairs
const BASE_PRICES: Record<string, number> = {
    'SOL-USDC': 100.5,
    'SOL-USDT': 100.3,
    'USDC-USDT': 1.0,
    'BONK-SOL': 0.00001,
    'RAY-SOL': 0.15,
};

function getBasePrice(tokenIn: string, tokenOut: string): number {
    const pairKey = `${tokenIn}-${tokenOut}`;
    const reversePairKey = `${tokenOut}-${tokenIn}`;

    if (BASE_PRICES[pairKey]) {
        return BASE_PRICES[pairKey];
    }
    if (BASE_PRICES[reversePairKey]) {
        return 1 / BASE_PRICES[reversePairKey];
    }

    // Default price for unknown pairs
    return 1.0;
}

export class MockDexRouter {
    /**
     * Get a quote from Raydium (mocked)
     * Raydium typically has slightly higher fees (0.3%) but often better liquidity
     */
    async getRaydiumQuote(
        tokenIn: string,
        tokenOut: string,
        amount: number
    ): Promise<DexQuote> {
        logger.info({ tokenIn, tokenOut, amount, dex: 'raydium' }, 'Fetching Raydium quote');

        // Simulate network delay
        await sleep(MOCK_QUOTE_DELAY_MS);

        const basePrice = getBasePrice(tokenIn, tokenOut);

        // Add some realistic variance (±2%)
        const priceVariance = 0.98 + Math.random() * 0.04;
        const price = basePrice * priceVariance;

        const fee = 0.003; // 0.3% fee for Raydium
        const outputAmount = amount * price * (1 - fee);
        const feeAmount = amount * price * fee;

        const quote: DexQuote = {
            dex: DexName.RAYDIUM,
            price,
            outputAmount,
            fee,
            feeAmount,
            timestamp: Date.now(),
        };

        logger.info({ quote }, 'Raydium quote received');
        return quote;
    }

    /**
     * Get a quote from Meteora (mocked)
     * Meteora typically has lower fees (0.2%) but might have less liquidity
     */
    async getMeteorQuote(
        tokenIn: string,
        tokenOut: string,
        amount: number
    ): Promise<DexQuote> {
        logger.info({ tokenIn, tokenOut, amount, dex: 'meteora' }, 'Fetching Meteora quote');

        // Simulate network delay
        await sleep(MOCK_QUOTE_DELAY_MS);

        const basePrice = getBasePrice(tokenIn, tokenOut);

        // Add some realistic variance (±2-5%, slightly higher variance than Raydium)
        const priceVariance = 0.97 + Math.random() * 0.05;
        const price = basePrice * priceVariance;

        const fee = 0.002; // 0.2% fee for Meteora
        const outputAmount = amount * price * (1 - fee);
        const feeAmount = amount * price * fee;

        const quote: DexQuote = {
            dex: DexName.METEORA,
            price,
            outputAmount,
            fee,
            feeAmount,
            timestamp: Date.now(),
        };

        logger.info({ quote }, 'Meteora quote received');
        return quote;
    }

    /**
     * Execute a swap on the selected DEX (mocked)
     */
    async executeSwap(
        dex: DexName,
        tokenIn: string,
        tokenOut: string,
        amount: number,
        expectedPrice: number
    ): Promise<{
        txHash: string;
        executedPrice: number;
        slippage: number;
        gasFee: number;
    }> {
        logger.info({ dex, tokenIn, tokenOut, amount }, 'Executing swap');

        // Simulate execution time (2-3 seconds)
        const executionTime =
            MOCK_EXECUTION_MIN_MS +
            Math.random() * (MOCK_EXECUTION_MAX_MS - MOCK_EXECUTION_MIN_MS);
        await sleep(executionTime);

        // Simulate slight slippage (0-1%)
        const slippagePercent = Math.random() * 0.01;
        const executedPrice = expectedPrice * (1 - slippagePercent);

        // Simulate gas fee (0.000005 SOL = ~$0.0005)
        const gasFee = 0.000005;

        const txHash = generateMockTxHash();

        logger.info(
            { txHash, executedPrice, slippage: slippagePercent, gasFee },
            'Swap executed successfully'
        );

        return {
            txHash,
            executedPrice,
            slippage: slippagePercent,
            gasFee,
        };
    }
}

export const mockDexRouter = new MockDexRouter();
