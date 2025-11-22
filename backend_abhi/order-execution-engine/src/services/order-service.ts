import { nanoid } from 'nanoid';
import { Order, CreateOrderDto, OrderType, OrderStatus } from '../types/dex.js';
import { query } from '../db/index.js';
import pino from 'pino';

const logger = pino({ name: 'order-service' });

export class OrderService {
    /**
     * Create a new order
     */
    async createOrder(dto: CreateOrderDto): Promise<Order> {
        const orderId = nanoid();

        const orderType = dto.orderType || OrderType.MARKET;
        const status = OrderStatus.PENDING;

        logger.info({ orderId, dto }, 'Creating new order');

        const result = await query(
            `INSERT INTO orders (
        id, user_id, token_in, token_out, amount, order_type, status, retry_count
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0)
      RETURNING *`,
            [orderId, dto.userId || null, dto.tokenIn, dto.tokenOut, dto.amount, orderType, status]
        );

        const order = this.mapRowToOrder(result.rows[0]);

        // Add to status history
        await this.addStatusHistory(orderId, status, { message: 'Order created' });

        logger.info({ orderId, order }, 'Order created successfully');
        return order;
    }

    /**
     * Get an order by ID
     */
    async getOrder(orderId: string): Promise<Order | null> {
        const result = await query('SELECT * FROM orders WHERE id = $1', [orderId]);

        if (result.rows.length === 0) {
            return null;
        }

        return this.mapRowToOrder(result.rows[0]);
    }

    /**
     * Update order status
     */
    async updateOrderStatus(
        orderId: string,
        status: OrderStatus,
        details?: Record<string, any>
    ): Promise<void> {
        logger.info({ orderId, status, details }, 'Updating order status');

        const updates: string[] = ['status = $2', 'updated_at = NOW()'];
        const values: any[] = [orderId, status];
        let paramCounter = 3;

        if (status === OrderStatus.CONFIRMED) {
            updates.push(`confirmed_at = NOW()`);
        }

        if (details?.errorMessage) {
            updates.push(`error_message = $${paramCounter}`);
            values.push(details.errorMessage);
            paramCounter++;
        }

        if (details?.selectedDex) {
            updates.push(`selected_dex = $${paramCounter}`);
            values.push(details.selectedDex);
            paramCounter++;
        }

        if (details?.raydiumQuote) {
            updates.push(`raydium_quote = $${paramCounter}`);
            values.push(JSON.stringify(details.raydiumQuote));
            paramCounter++;
        }

        if (details?.meteoraQuote) {
            updates.push(`meteora_quote = $${paramCounter}`);
            values.push(JSON.stringify(details.meteoraQuote));
            paramCounter++;
        }

        if (details?.routingDecision) {
            updates.push(`routing_decision = $${paramCounter}`);
            values.push(JSON.stringify(details.routingDecision));
            paramCounter++;
        }

        if (details?.txHash) {
            updates.push(`tx_hash = $${paramCounter}`);
            values.push(details.txHash);
            paramCounter++;
        }

        if (details?.executedPrice !== undefined) {
            updates.push(`executed_price = $${paramCounter}`);
            values.push(details.executedPrice);
            paramCounter++;
        }

        if (details?.slippage !== undefined) {
            updates.push(`slippage = $${paramCounter}`);
            values.push(details.slippage);
            paramCounter++;
        }

        if (details?.gasFee !== undefined) {
            updates.push(`gas_fee = $${paramCounter}`);
            values.push(details.gasFee);
            paramCounter++;
        }

        await query(
            `UPDATE orders SET ${updates.join(', ')} WHERE id = $1`,
            values
        );

        // Add to status history
        await this.addStatusHistory(orderId, status, details);
    }

    /**
     * Increment retry count
     */
    async incrementRetryCount(orderId: string): Promise<number> {
        const result = await query(
            `UPDATE orders SET retry_count = retry_count + 1 WHERE id = $1 RETURNING retry_count`,
            [orderId]
        );

        return result.rows[0].retry_count;
    }

    /**
     * Add entry to order status history
     */
    private async addStatusHistory(
        orderId: string,
        status: OrderStatus,
        details?: Record<string, any>
    ): Promise<void> {
        await query(
            `INSERT INTO order_status_history (order_id, status, details) VALUES ($1, $2, $3)`,
            [orderId, status, JSON.stringify(details || {})]
        );
    }

    /**
     * Get recent orders
     */
    async getRecentOrders(limit: number = 50): Promise<Order[]> {
        const result = await query(
            'SELECT * FROM orders ORDER BY created_at DESC LIMIT $1',
            [limit]
        );

        return result.rows.map((row) => this.mapRowToOrder(row));
    }

    /**
     * Get orders by status
     */
    async getOrdersByStatus(status: OrderStatus): Promise<Order[]> {
        const result = await query(
            'SELECT * FROM orders WHERE status = $1 ORDER BY created_at DESC',
            [status]
        );

        return result.rows.map((row) => this.mapRowToOrder(row));
    }

    /**
     * Map database row to Order object
     */
    private mapRowToOrder(row: any): Order {
        return {
            id: row.id,
            userId: row.user_id,
            tokenIn: row.token_in,
            tokenOut: row.token_out,
            amount: parseFloat(row.amount),
            orderType: row.order_type as OrderType,
            status: row.status as OrderStatus,
            selectedDex: row.selected_dex,
            raydiumQuote: row.raydium_quote,
            meteoraQuote: row.meteora_quote,
            routingDecision: row.routing_decision,
            txHash: row.tx_hash,
            executedPrice: row.executed_price ? parseFloat(row.executed_price) : undefined,
            slippage: row.slippage ? parseFloat(row.slippage) : undefined,
            gasFee: row.gas_fee ? parseFloat(row.gas_fee) : undefined,
            errorMessage: row.error_message,
            retryCount: row.retry_count,
            metadata: row.metadata,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            confirmedAt: row.confirmed_at,
        };
    }
}

export const orderService = new OrderService();
