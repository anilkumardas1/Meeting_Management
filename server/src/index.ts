import { createApp } from './app.js';
import { config } from './config.js';
import { runMigrations, waitForDatabase } from './db/migrate.js';
import { pool } from './db/pool.js';

async function main() {
  await waitForDatabase();
  await runMigrations();

  const server = createApp().listen(config.port, () => {
    console.log(`Booking API listening on http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    server.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('Failed to start the API', error);
  process.exit(1);
});
