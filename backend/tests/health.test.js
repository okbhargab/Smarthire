import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';

describe('Proofr backend Phase 0 config', () => {
  it('enforces testMode = true by default', () => {
    assert.equal(env.testMode, true);
  });
});
