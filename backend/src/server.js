import app from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { runMigrations } from './config/migrate.js';

async function startServer() {
  const migrationResult = await runMigrations();
  logger.info(migrationResult, 'PostgreSQL migrations verified');

  app.listen(env.port, '0.0.0.0', () => {
    logger.info(
      { port: env.port, testModeEnforced: env.testMode },
      'Proofr Express backend listening'
    );
  });
}

startServer().catch((err) => {
  logger.error({ err }, 'Failed to start Proofr Express backend');
  process.exit(1);
});