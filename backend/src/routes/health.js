import { Router } from 'express';
import { checkDatabaseHealth } from '../config/db.js';
import { env } from '../config/env.js';
import { checkAiServiceHealth } from '../services/aiClient.js';

const router = Router();

router.get('/health', async (_req, res) => {
  const status = {
    status: 'ok',
    service: 'proofr-backend',
    testModeEnforced: env.testMode,
    database: { connected: false, pgvectorEnabled: false },
    aiService: { connected: false },
  };

  let degraded = false;

  try {
    status.database = await checkDatabaseHealth();
  } catch (err) {
    degraded = true;
    status.database = { connected: false, error: err.message };
  }

  try {
    const aiHealth = await checkAiServiceHealth();
    status.aiService = { connected: true, details: aiHealth };
  } catch (err) {
    degraded = true;
    status.aiService = { connected: false, error: err.message };
  }

  if (degraded) {
    status.status = 'degraded';
  }

  res.status(degraded ? 503 : 200).json(status);
});

export default router;
