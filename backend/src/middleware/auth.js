import { AppError, asyncHandler } from '../utils/errors.js';
import { findUserById } from '../modules/auth/auth.repository.js';
import { sanitizeUser, verifyAuthToken } from '../modules/auth/auth.service.js';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    throw new AppError(401, 'AUTH_REQUIRED', 'Authorization Bearer token is required');
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    throw new AppError(401, 'AUTH_REQUIRED', 'Authorization Bearer token is required');
  }

  const payload = verifyAuthToken(token);
  const user = await findUserById(payload.sub);
  if (!user) {
    throw new AppError(401, 'USER_NOT_FOUND', 'User associated with token no longer exists');
  }

  req.user = sanitizeUser(user);
  next();
});