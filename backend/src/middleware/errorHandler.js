import { logger } from '../config/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} does not exist`,
  });
}

export function errorHandler(err, req, res, _next) {
  logger.error({ err, path: req.originalUrl }, 'Request error');

  if (err?.name === 'MulterError') {
    return res.status(400).json({
      error: err.code || 'UPLOAD_ERROR',
      message: err.message || 'File upload failed',
    });
  }

  if (err?.code === '23505') {
    return res.status(409).json({
      error: 'CONFLICT',
      message: 'A record with this unique value already exists',
    });
  }

  const status = err.statusCode || err.status || 500;
  const payload = {
    error: err.code || 'INTERNAL_ERROR',
    message: err.message || 'An unexpected error occurred',
  };
  if (err.details !== undefined) {
    payload.details = err.details;
  }

  return res.status(status).json(payload);
}