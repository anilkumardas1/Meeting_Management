import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './tests/helpers/testDatabaseUrl.js';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // The suites truncate `bookings`, so they run against their own database,
    // created by globalSetup, never against the one the dev stack is using.
    env: { DATABASE_URL: TEST_DATABASE_URL },
    globalSetup: ['tests/helpers/globalSetup.ts'],
    // api and concurrency share that database, so they must not run at the same time.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
