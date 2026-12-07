import app from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { runMigrations } from './config/migrate.js';
import { syncRepliesWithImap } from './modules/emails/emails.repository.js';

function startImapBackgroundPoller() {
  if (!env.imap.user || !env.imap.pass) {
    logger.info('IMAP credentials not set; background reply poller disabled (manual sync available once configured)');
    return null;
  }

  let running = false;
  const intervalMs = env.imap.pollIntervalSeconds * 1000;
  const timer = setInterval(async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      const result = await syncRepliesWithImap({ sinceDays: 7 });
      if (result.insertedReplies > 0) {
        logger.info(
          { insertedReplies: result.insertedReplies, checkedMessages: result.checkedMessages },
          'Background IMAP sync recorded new replies'
        );
      }
    } catch (err) {
      logger.warn({ err: err.message, code: err.code }, 'Background IMAP sync attempt failed');
    } finally {
      running = false;
    }
  }, intervalMs);

  timer.unref();
  logger.info(
    { pollIntervalSeconds: env.imap.pollIntervalSeconds },
    'Background IMAP reply poller started'
  );
  return timer;
}

async function startServer() {
  const migrationResult = await runMigrations();
  logger.info(migrationResult, 'PostgreSQL migrations verified');

  app.listen(env.port, '0.0.0.0', () => {
    logger.info(
      { port: env.port, testModeEnforced: env.testMode },
      'Proofr Express backend listening'
    );
    startImapBackgroundPoller();
  });
}

startServer().catch((err) => {
  logger.error({ err }, 'Failed to start Proofr Express backend');
  process.exit(1);
});