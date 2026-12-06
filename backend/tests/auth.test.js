import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  loginUser,
  registerUser,
  verifyAuthToken,
} from '../src/modules/auth/auth.service.js';
import { loginSchema, registerSchema } from '../src/modules/auth/auth.schemas.js';
import { updateProfileSchema } from '../src/modules/profile/profile.schemas.js';

function createInMemoryAuthRepo() {
  const users = new Map();
  let seq = 1;

  return {
    async findUserByEmail(email) {
      return users.get(email.toLowerCase()) || null;
    },
    async findUserById(id) {
      for (const user of users.values()) {
        if (user.id === id) return user;
      }
      return null;
    },
    async createUserWithProfile({ name, email, passwordHash }) {
      const now = new Date().toISOString();
      const record = {
        id: `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`,
        name,
        email,
        password_hash: passwordHash,
        created_at: now,
        updated_at: now,
      };
      users.set(email.toLowerCase(), record);
      return record;
    },
  };
}

describe('Phase 1 Auth & Profile schemas', () => {
  it('validates registration payload and rejects weak passwords', () => {
    const ok = registerSchema.safeParse({
      name: 'Riya Verma',
      email: 'riya@example.com',
      password: 'Password123',
    });
    assert.equal(ok.success, true);

    const weak = registerSchema.safeParse({
      name: 'Riya Verma',
      email: 'riya@example.com',
      password: '123',
    });
    assert.equal(weak.success, false);
  });

  it('validates login and profile patch payloads', () => {
    assert.equal(
      loginSchema.safeParse({ email: 'a@b.com', password: 'secret' }).success,
      true
    );
    assert.equal(
      updateProfileSchema.safeParse({
        headline: 'Backend Intern',
        skills: ['Node.js', 'PostgreSQL'],
        profileConfirmed: true,
        projects: [{ name: 'Proofr', technologies: ['Express'] }],
      }).success,
      true
    );
  });
});

describe('Phase 1 Auth service', () => {
  it('registers, hashes password, signs JWT, and logs in', async () => {
    const repo = createInMemoryAuthRepo();

    const registered = await registerUser(
      {
        name: 'Aarav Patel',
        email: 'Aarav@Example.com',
        password: 'StrongPassword99',
      },
      repo
    );

    assert.equal(registered.user.email, 'aarav@example.com');
    assert.ok(registered.token);
    const decoded = verifyAuthToken(registered.token);
    assert.equal(decoded.sub, registered.user.id);

    const loggedIn = await loginUser(
      { email: 'aarav@example.com', password: 'StrongPassword99' },
      repo
    );
    assert.equal(loggedIn.user.id, registered.user.id);
    assert.ok(loggedIn.token);
  });

  it('rejects duplicate email registration with 409', async () => {
    const repo = createInMemoryAuthRepo();
    await registerUser(
      { name: 'User One', email: 'dup@example.com', password: 'Password123' },
      repo
    );

    await assert.rejects(
      () =>
        registerUser(
          { name: 'User Two', email: 'DUP@example.com', password: 'Password123' },
          repo
        ),
      (err) => err.statusCode === 409 && err.code === 'EMAIL_EXISTS'
    );
  });

  it('rejects wrong password with 401 and invalid token with 401', async () => {
    const repo = createInMemoryAuthRepo();
    await registerUser(
      { name: 'User One', email: 'u1@example.com', password: 'Password123' },
      repo
    );

    await assert.rejects(
      () => loginUser({ email: 'u1@example.com', password: 'WrongPassword' }, repo),
      (err) => err.statusCode === 401 && err.code === 'INVALID_CREDENTIALS'
    );

    assert.throws(
      () => verifyAuthToken('not.a.valid.jwt'),
      (err) => err.statusCode === 401 && err.code === 'INVALID_TOKEN'
    );
  });
});