import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { logger } from './logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Resolves the migrations directory whether running inside Docker (/app/database/migrations)
 * or directly on the host machine (proofr/database/migrations).
 */
export function resolveMigrationsDir() {
  const candidates = [
    path.resolve(process.cwd(), 'database/migrations'),
    path.resolve(__dirname, '../../../database/migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  throw new Error(`Database migrations directory not found. Checked: ${candidates.join(', ')}`);
}

/**
 * Applies pending SQL migration files in lexical order inside individual transactions.
 */
export async function runMigrations() {
  const migrationsDir = resolveMigrationsDir();
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const appliedRes = await client.query('SELECT filename FROM schema_migrations');
    const applied = new Set(appliedRes.rows.map((row) => row.filename));

    const executed = [];
    for (const file of files) {
      if (applied.has(file)) {
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        executed.push(file);
        logger.info({ migration: file }, 'Applied database migration');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return { total: files.length, executed };
  } finally {
    client.release();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runMigrations()
    .then((result) => {
      logger.info(result, 'Database migration check completed');
      return pool.end();
    })
    .catch(async (err) => {
      logger.error({ err }, 'Database migration failed');
      await pool.end();
      process.exit(1);
    });
}