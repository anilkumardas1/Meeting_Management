import pg from 'pg';
import { TEST_DATABASE_URL, databaseNameOf, maintenanceUrl } from './testDatabaseUrl.js';

/**
 * Creates the test database once per run if it is not there yet, so `npm test`
 * works against a freshly started `docker compose up -d db` with no extra step.
 * The schema itself is applied by the migrations, from the suites.
 */
export default async function setup(): Promise<void> {
  const name = databaseNameOf(TEST_DATABASE_URL);
  const client = await connectWithRetry();

  try {
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (existing.rowCount === 0) {
      // Identifiers cannot be parameterised. The name comes from our own config,
      // never from user input, and is quoted here all the same.
      await client.query('CREATE DATABASE "' + name.replace(/"/g, '""') + '"');
      console.log('Created test database ' + name);
    }
  } finally {
    await client.end();
  }
}

/**
 * The database container may still be starting when `npm test` is run. A pg
 * Client cannot be reused after a failed connect, so each attempt gets a new one.
 */
async function connectWithRetry(attempts = 20, delayMs = 1000): Promise<pg.Client> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const client = new pg.Client({ connectionString: maintenanceUrl(TEST_DATABASE_URL) });
    try {
      await client.connect();
      return client;
    } catch (error) {
      lastError = error;
      await client.end().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw new Error(
    'Could not reach PostgreSQL at ' +
      maintenanceUrl(TEST_DATABASE_URL) +
      '. Is `docker compose up -d db` running? ' +
      (lastError as Error)?.message,
  );
}
