import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || '';

if (nodeEnv === 'production' && (!jwtSecret || jwtSecret.length < 32 || jwtSecret.includes('replace'))) {
  throw new Error('JWT_SECRET must be set to a strong secret (32+ chars) in production');
}

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv,
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://proofr_user:change_this_password@localhost:5432/proofr',
  jwtSecret: jwtSecret || 'dev_only_replace_in_env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, ''),
  // Critical safety enforcement: outbound mail is ALWAYS redirected in test mode.
  testMode: true,
  testEmail: (process.env.TEST_EMAIL || '').trim(),
  smtp: {
    host: (process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: process.env.SMTP_PASS || '',
  },
  imap: {
    host: (process.env.IMAP_HOST || 'imap.gmail.com').trim(),
    port: Number(process.env.IMAP_PORT || 993),
    user: (process.env.IMAP_USER || '').trim(),
    pass: process.env.IMAP_PASS || '',
    pollIntervalSeconds: Math.max(15, Number(process.env.IMAP_POLL_INTERVAL_SECONDS || 60)),
  },
  logLevel: process.env.LOG_LEVEL || 'info',
};