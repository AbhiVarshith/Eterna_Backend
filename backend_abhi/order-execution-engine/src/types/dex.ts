// Type definitions for DEX and Order structures

export enum OrderType {
    MARKET = 'market',
    LIMIT = 'limit',
    SNIPER = 'sniper',
}

export enum OrderStatus {
    PENDING = 'pending',
    ROUTING = 'routing',
    BUILDING = 'building',
    SUBMITTED = 'submitted',
    CONFIRMED = 'confirmed',
    FAILED = 'failed',
}

export enum DexName {
    RAYDIUM = 'raydium',
    METEORA = 'meteora',
}

export interface DexQuote {
    dex: DexName;
    price: number; // Output amount per input token
    outputAmount: number;
    fee: number; // Fee percentage
    feeAmount: number; // Absolute fee amount
    timestamp: number;
}

export interface RoutingDecision {
    selectedDex: DexName;
    raydiumQuote: DexQuote;
    meteoraQuote: DexQuote;
    reason: string;
    priceDifference: number; // Percentage difference
    timestamp: number;
}

export interface ExecutionResult {
    txHash: string;
    executedPrice: number;
    slippage: number;
    gasFee: number;
    timestamp: number;
}

export interface Order {
    id: string;
    userId?: string;
    tokenIn: string;
    tokenOut: string;
    amount: number;
    orderType: OrderType;
    status: OrderStatus;
    selectedDex?: DexName;
    raydiumQuote?: DexQuote;
    meteoraQuote?: DexQuote;
    routingDecision?: RoutingDecision;
    txHash?: string;
    executedPrice?: number;
    slippage?: number;
    gasFee?: number;
    errorMessage?: string;
    retryCount: number;
    metadata?: Record<string, any>;
    createdAt: Date;
    updatedAt: Date;
    confirmedAt?: Date;
}

export interface CreateOrderDto {
    userId?: string;
    tokenIn: string;
    tokenOut: string;
    amount: number;
    orderType?: OrderType;
}

export interface OrderStatusUpdate {
    orderId: string;
    status: OrderStatus;
    timestamp: number;
    details?: {
        dex?: DexName;
        price?: number;
        txHash?: string;
        error?: string;
        routingDecision?: RoutingDecision;
    };
}
