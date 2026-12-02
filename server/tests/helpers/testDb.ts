import { runMigrations, waitForDatabase } from '../../src/db/migrate.js';
import { pool } from '../../src/db/pool.js';

/**
 * These suites run against a real PostgreSQL instance (the `db` service in
 * docker-compose). The point of the exercise is the conflict and concurrency
 * behaviour, and that behaviour lives partly in the database, so a fake would
 * be testing the wrong thing.
 */
export async function setupTestDatabase(): Promise<void> {
  await waitForDatabase();
  await runMigrations();
}

export async function resetBookings(): Promise<void> {
  await pool.query('TRUNCATE bookings RESTART IDENTITY');
}

export async function closeTestDatabase(): Promise<void> {
  await pool.end();
}
