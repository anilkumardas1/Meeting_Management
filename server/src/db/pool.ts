import pg from 'pg';
import { config } from '../config.js';

/**
 * node-postgres returns timestamptz as a JS Date built from the session time
 * zone. The container may not be UTC, so we pin it per connection and keep
 * every Date in the process an absolute instant.
 */
export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 10,
  options: '-c timezone=UTC',
});

export type Db = pg.Pool | pg.PoolClient;

/**
 * Runs `fn` inside a transaction and always releases the client. Every write
 * path goes through this, which is what makes the advisory locks in
 * bookings.service transaction-scoped and therefore self-releasing.
 */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
