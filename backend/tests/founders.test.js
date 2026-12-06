import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  discoverFoundersBodySchema,
  dossierResponseSchema,
  extractedFoundersResponseSchema,
} from '../src/modules/founders/founders.schemas.js';

describe('Phase 4 Founder & Dossier schemas', () => {
  it('validates discover-founders options and FastAPI extraction response', () => {
    assert.equal(discoverFoundersBodySchema.safeParse({}).success, true);

    const parsed = extractedFoundersResponseSchema.safeParse({
      startup_name: 'Razorpay',
      domain: 'razorpay.com',
      pages_checked: ['https://razorpay.com/about/'],
      observed_company_emails: ['mahlaqa.haque@razorpay.com'],
      detected_email_pattern: '{first}.{last}',
      founders: [
        {
          name: 'Harshil Mathur',
          role: 'Co-Founder',
          contact_type: 'founder',
          identity_status: 'verified',
          identity_confidence: 90,
          evidence: [
            {
              source_url: 'https://razorpay.com/about/',
              claim: 'Identified Harshil Mathur as Co-Founder',
              snippet: 'Founded by Harshil Mathur and Shashank Kumar',
            },
          ],
          contacts: [
            {
              email: 'harshil.mathur@razorpay.com',
              source_url: 'https://razorpay.com/about/',
              discovery_method: 'cross_employee_pattern_inferred',
              verification_status: 'pattern_inferred_unverified',
              confidence_score: 55,
              syntax_valid: true,
              mx_valid: true,
              check_details: { mail_provider: 'Google Workspace' },
            },
          ],
        },
      ],
      warnings: [],
    });
    assert.equal(parsed.success, true);
  });

  it('validates dossier response schema', () => {
    const ok = dossierResponseSchema.safeParse({
      background_summary: 'Co-founder building fintech APIs.',
      candidate_relevance: 'Matches candidate FastAPI and PostgreSQL experience.',
      recommended_project: 'Thehro',
      outreach_angle: 'Discuss fraud detection telemetry.',
      what_to_mention: ['Thehro scam detection pipeline'],
      uncertainties: ['No verified open internship posted'],
    });
    assert.equal(ok.success, true);
  });
});