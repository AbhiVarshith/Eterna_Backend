import { Pool, PoolClient, QueryResult } from 'pg';
import { readFileSync } from 'fs';
import { join } from 'path';
import pino from 'pino';

const logger = pino({ name: 'database' });

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    database: process.env.POSTGRES_DB || 'order_execution',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
    logger.error({ err }, 'Unexpected database pool error');
});

export async function query<T = any>(
    text: string,
    params?: any[]
): Promise<QueryResult<T>> {
    const start = Date.now();
    try {
        const result = await pool.query<T>(text, params);
        const duration = Date.now() - start;
        logger.debug({ text, duration, rows: result.rowCount }, 'Executed query');
        return result;
    } catch (error) {
        logger.error({ text, error }, 'Query error');
        throw error;
    }
}

export async function getClient(): Promise<PoolClient> {
    return await pool.query;
}

export async function initializeDatabase(): Promise<void> {
    try {
        logger.info('Initializing database...');

        // Check if tables exist
        const result = await query(
            "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'orders')"
        );

        if (!result.rows[0].exists) {
            logger.info('Creating database schema...');
            const schemaPath = join(__dirname, 'schema.sql');
            const schema = readFileSync(schemaPath, 'utf-8');
            await query(schema);
            logger.info('Database schema created successfully');
        } else {
            logger.info('Database schema already exists');
        }
    } catch (error) {
        logger.error({ error }, 'Failed to initialize database');
        throw error;
    }
}

export async function closeDatabase(): Promise<void> {
    logger.info('Closing database connection pool');
    await pool.end();
}

export default {
    query,
    getClient,
    initializeDatabase,
    closeDatabase,
};
