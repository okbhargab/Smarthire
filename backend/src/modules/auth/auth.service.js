import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import * as authRepo from './auth.repository.js';

const BCRYPT_ROUNDS = 10;

export function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.created_at || user.createdAt,
    updatedAt: user.updated_at || user.updatedAt,
  };
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export function verifyAuthToken(token) {
  try {
    return jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired');
  }
}

export async function registerUser({ name, email, password }, repo = authRepo) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await repo.findUserByEmail(normalizedEmail);
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const created = await repo.createUserWithProfile({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
  });

  const user = sanitizeUser(created);
  const token = signAuthToken(user);
  return { user, token };
}

export async function loginUser({ email, password }, repo = authRepo) {
  const normalizedEmail = email.trim().toLowerCase();
  const record = await repo.findUserByEmail(normalizedEmail);
  if (!record) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const matches = await bcrypt.compare(password, record.password_hash);
  if (!matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const user = sanitizeUser(record);
  const token = signAuthToken(user);
  return { user, token };
}