import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';

import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/health.js';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.corsOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(pinoHttp({ logger }));

app.use(healthRoutes);

app.get('/api', (_req, res) => {
  res.json({
    service: 'proofr-backend',
    version: '0.1.0',
    testModeEnforced: env.testMode,
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
