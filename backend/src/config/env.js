import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://proofr_user:change_this_password@localhost:5432/proofr',
  jwtSecret: process.env.JWT_SECRET || 'dev_insecure_secret_replace_in_env',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, ''),
  // Critical safety enforcement: outbound mail is ALWAYS redirected in test mode.
  testMode: true,
  testEmail: process.env.TEST_EMAIL || '',
  logLevel: process.env.LOG_LEVEL || 'info',
};
