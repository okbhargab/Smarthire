import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  extractedStartupSchema,
  ingestManualSchema,
  ingestYcSchema,
  updateStartupStatusSchema,
} from '../src/modules/startups/startups.schemas.js';

describe('Phase 3 Startup ingestion schemas', () => {
  it('validates YC and manual ingestion request payloads', () => {
    assert.equal(ingestYcSchema.safeParse({ limit: 15, useLlm: true }).success, true);
    assert.equal(ingestYcSchema.safeParse({ limit: 100 }).success, false);

    assert.equal(
      ingestManualSchema.safeParse({ name: 'Razorpay', website: 'https://razorpay.com' }).success,
      true
    );
    assert.equal(
      updateStartupStatusSchema.safeParse({ verificationStatus: 'verified' }).success,
      true
    );
  });

  it('validates extracted startup payload from FastAPI', () => {
    const ok = extractedStartupSchema.safeParse({
      name: 'Razorpay',
      normalized_name: 'razorpay',
      website: 'https://razorpay.com/',
      domain: 'razorpay.com',
      industry: 'FinTech',
      description: 'Payment suite for online businesses',
      product: 'Payment gateway',
      problem_solved: 'Online payment infrastructure',
      technologies: ['API', 'SaaS'],
      location: 'Bengaluru, India',
      source: 'manual',
      source_url: 'https://razorpay.com',
      hiring_status: 'uncertain',
      job_opening_url: 'https://razorpay.com/careers/',
      verification_status: 'verified',
      website_accessible: true,
      robots_allowed: true,
      evidence: [
        {
          source_url: 'https://razorpay.com/',
          claim: 'Official website accessible',
          snippet: 'Online Payments India',
        },
      ],
      warnings: [],
    });
    assert.equal(ok.success, true);
  });
});