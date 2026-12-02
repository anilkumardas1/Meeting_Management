/**
 * The suites truncate `bookings` between tests, so they must never point at the
 * database the dev stack is using. They get their own, created on demand by
 * tests/helpers/globalSetup.ts.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://booking:booking@localhost:5433/booking_test';

/** The same server, but the maintenance database: you cannot CREATE DATABASE from inside it. */
export function maintenanceUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  url.pathname = '/postgres';
  return url.toString();
}

export function databaseNameOf(databaseUrl: string): string {
  return new URL(databaseUrl).pathname.replace(/^\//, '');
}
