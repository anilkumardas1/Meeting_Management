function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable ${name}.`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required(
    'DATABASE_URL',
    'postgres://booking:booking@localhost:5433/booking',
  ),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
};
