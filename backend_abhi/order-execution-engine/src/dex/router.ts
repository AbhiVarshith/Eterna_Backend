import { DexName, DexQuote, RoutingDecision } from '../types/dex.js';
import { mockDexRouter } from './mock-router.js';
import pino from 'pino';

const logger = pino({ name: 'dex-router' });

export class DexRouter {
    private slippageTolerance: number;

    constructor(slippageTolerance: number = 0.01) {
        this.slippageTolerance = slippageTolerance;
    }

    /**
     * Get quotes from all supported DEXs
     */
    async getQuotes(
        tokenIn: string,
        tokenOut: string,
        amount: number
    ): Promise<{ raydiumQuote: DexQuote; meteoraQuote: DexQuote }> {
        logger.info({ tokenIn, tokenOut, amount }, 'Fetching quotes from all DEXs');

        // Fetch quotes from both DEXs in parallel
        const [raydiumQuote, meteoraQuote] = await Promise.all([
            mockDexRouter.getRaydiumQuote(tokenIn, tokenOut, amount),
            mockDexRouter.getMeteorQuote(tokenIn, tokenOut, amount),
        ]);

        return { raydiumQuote, meteoraQuote };
    }

    /**
     * Compare quotes and select the best execution venue
     * Best is determined by highest output amount after fees
     */
    selectBestDex(
        raydiumQuote: DexQuote,
        meteoraQuote: DexQuote
    ): RoutingDecision {
        logger.info('Comparing DEX quotes for best execution');

        // Compare net output amounts (after fees)
        const raydiumNet = raydiumQuote.outputAmount;
        const meteoraNet = meteoraQuote.outputAmount;

        const selectedDex =
            raydiumNet >= meteoraNet ? DexName.RAYDIUM : DexName.METEORA;

        // Calculate price difference percentage
        const priceDifference =
            Math.abs(raydiumNet - meteoraNet) / Math.max(raydiumNet, meteoraNet);

        const reason = this.generateReason(
            selectedDex,
            raydiumQuote,
            meteoraQuote,
            priceDifference
        );

        const decision: RoutingDecision = {
            selectedDex,
            raydiumQuote,
            meteoraQuote,
            reason,
            priceDifference,
            timestamp: Date.now(),
        };

        logger.info(
            {
                selectedDex,
                raydiumOutput: raydiumNet,
                meteoraOutput: meteoraNet,
                priceDifference: `${(priceDifference * 100).toFixed(2)}%`,
                reason,
            },
            'Routing decision made'
        );

        return decision;
    }

    /**
     * Generate human-readable reason for DEX selection
     */
    private generateReason(
        selectedDex: DexName,
        raydiumQuote: DexQuote,
        meteoraQuote: DexQuote,
        priceDifference: number
    ): string {
        const selected = selectedDex === DexName.RAYDIUM ? raydiumQuote : meteoraQuote;
        const other = selectedDex === DexName.RAYDIUM ? meteoraQuote : raydiumQuote;

        const betterBy = ((selected.outputAmount - other.outputAmount) / other.outputAmount * 100).toFixed(2);

        if (priceDifference < 0.001) {
            return `${selectedDex} selected (prices nearly identical, ${betterBy}% better output)`;
        }

        return `${selectedDex} offers ${betterBy}% better output (${selected.outputAmount.toFixed(6)} vs ${other.outputAmount.toFixed(6)})`;
    }

    /**
     * Route and execute order on best DEX
     */
    async routeAndExecute(
        tokenIn: string,
        tokenOut: string,
        amount: number
    ): Promise<{
        routingDecision: RoutingDecision;
        executionResult: {
            txHash: string;
            executedPrice: number;
            slippage: number;
            gasFee: number;
        };
    }> {
        // Step 1: Get quotes from all DEXs
        const { raydiumQuote, meteoraQuote } = await this.getQuotes(
            tokenIn,
            tokenOut,
            amount
        );

        // Step 2: Select best DEX
        const routingDecision = this.selectBestDex(raydiumQuote, meteoraQuote);

        // Step 3: Execute on selected DEX
        const selectedQuote =
            routingDecision.selectedDex === DexName.RAYDIUM
                ? raydiumQuote
                : meteoraQuote;

        const executionResult = await mockDexRouter.executeSwap(
            routingDecision.selectedDex,
            tokenIn,
            tokenOut,
            amount,
            selectedQuote.price
        );

        // Step 4: Verify slippage is within tolerance
        const actualSlippage = Math.abs(
            (executionResult.executedPrice - selectedQuote.price) / selectedQuote.price
        );

        if (actualSlippage > this.slippageTolerance) {
            const error = `Slippage ${(actualSlippage * 100).toFixed(2)}% exceeds tolerance ${(this.slippageTolerance * 100).toFixed(2)}%`;
            logger.error({ actualSlippage, tolerance: this.slippageTolerance }, error);
            throw new Error(error);
        }

        return {
            routingDecision,
            executionResult,
        };
    }
}

export const dexRouter = new DexRouter(
    parseFloat(process.env.SLIPPAGE_TOLERANCE || '0.01')
);
