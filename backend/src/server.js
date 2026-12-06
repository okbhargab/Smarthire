import app from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';

app.listen(env.port, '0.0.0.0', () => {
  logger.info(
    { port: env.port, testModeEnforced: env.testMode },
    'Proofr Express backend listening'
  );
});
