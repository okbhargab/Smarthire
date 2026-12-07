import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  aiEmailGenerateResponseSchema,
  generateEmailBodySchema,
  updateEmailDraftSchema,
} from '../src/modules/emails/emails.schemas.js';

describe('Phase 6 Email generation and draft schemas', () => {
  it('validates generate and draft edit payloads', () => {
    const genOk = generateEmailBodySchema.safeParse({
      founderId: 'a2a0e6ad-c4b0-4a5b-a26e-a8020813a65b',
      contactType: 'founder',
      outreachPurpose: 'cold_outreach',
    });
    assert.equal(genOk.success, true);

    const editOk = updateEmailDraftSchema.safeParse({
      subject: 'Thehro telemetry & Razorpay engineering',
      body: 'Hi Harshil, I noticed Razorpay payment infrastructure and wanted to share my work on Thehro.',
    });
    assert.equal(editOk.success, true);

    const editBad = updateEmailDraftSchema.safeParse({ subject: '', body: 'short' });
    assert.equal(editBad.success, false);
  });

  it('validates FastAPI email generation payload before DB save', () => {
    const aiOk = aiEmailGenerateResponseSchema.safeParse({
      subject: 'Thehro & Razorpay',
      body: 'Hi Harshil, ...',
      explanation: {
        selected_project: 'Thehro',
        outreach_angle: 'founder cold_outreach',
        contact_type: 'founder',
        outreach_purpose: 'cold_outreach',
        founder_fact_used: 'Co-Founder',
        startup_fact_used: 'Payment APIs',
        job_opening_mentioned: false,
      },
      validation: {
        valid: true,
        word_count: 120,
        in_target_range: true,
        job_opening_mentioned: false,
        warnings: [],
        errors: [],
      },
    });
    assert.equal(aiOk.success, true);
  });
});
