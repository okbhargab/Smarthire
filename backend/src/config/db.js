import pg from 'pg';
import { env } from './env.js';
import { logger } from './logger.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  logger.error({ err }, 'Unexpected PostgreSQL pool error');
});

export async function checkDatabaseHealth() {
  const start = Date.now();
  const result = await pool.query(
    "SELECT 1 AS ok, EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS pgvector_enabled"
  );
  return {
    connected: result.rows[0]?.ok === 1,
    pgvectorEnabled: Boolean(result.rows[0]?.pgvector_enabled),
    latencyMs: Date.now() - start,
  };
}
