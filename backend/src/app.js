import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';

import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './modules/auth/auth.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import emailsRoutes from './modules/emails/emails.routes.js';
import foundersRoutes from './modules/founders/founders.routes.js';
import matchingRoutes from './modules/matching/matching.routes.js';
import meetingsRoutes from './modules/meetings/meetings.routes.js';
import conversationsRoutes from './modules/outreach/conversations.routes.js';
import profileRoutes from './modules/profile/profile.routes.js';
import startupsRoutes from './modules/startups/startups.routes.js';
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

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/startups', startupsRoutes);
app.use('/api/founders', foundersRoutes);
app.use('/api/matches', matchingRoutes);
app.use('/api/emails', emailsRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/meetings', meetingsRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;