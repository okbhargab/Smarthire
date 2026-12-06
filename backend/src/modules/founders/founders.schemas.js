import { z } from 'zod';

export const discoverFoundersBodySchema = z.object({
  useLlm: z.boolean().optional().default(true),
  enableSmtpProbe: z.boolean().optional().default(true),
  enablePassiveChecks: z.boolean().optional().default(true),
});

export const extractedFoundersResponseSchema = z.object({
  startup_name: z.string(),
  domain: z.string(),
  pages_checked: z.array(z.string()).default([]),
  observed_company_emails: z.array(z.string()).default([]),
  detected_email_pattern: z.string().nullable().optional(),
  founders: z
    .array(
      z.object({
        name: z.string().min(1),
        role: z.string().min(1),
        contact_type: z.enum(['founder', 'recruiter', 'senior_engineer']).default('founder'),
        profile_url: z.string().nullable().optional(),
        bio: z.string().default(''),
        background: z.record(z.unknown()).default({}),
        identity_status: z.enum(['verified', 'probable', 'unverified', 'conflicting']),
        identity_confidence: z.number().int().min(0).max(100),
        evidence: z
          .array(
            z.object({
              source_url: z.string().min(1),
              claim: z.string().min(1),
              snippet: z.string().default(''),
            })
          )
          .default([]),
        contacts: z
          .array(
            z.object({
              email: z.string().min(3),
              source_url: z.string().default(''),
              discovery_method: z.string(),
              verification_status: z.enum([
                'publicly_listed',
                'pattern_confirmed_passive',
                'smtp_mailbox_confirmed',
                'smtp_catch_all_candidate',
                'pattern_inferred_unverified',
                'syntax_valid',
                'domain_valid',
                'smtp_inconclusive',
                'unverified',
                'conflicting',
              ]),
              confidence_score: z.number().int().min(0).max(100),
              syntax_valid: z.boolean(),
              mx_valid: z.boolean(),
              check_details: z.record(z.unknown()).default({}),
            })
          )
          .default([]),
      })
    )
    .default([]),
  warnings: z.array(z.string()).default([]),
});

export const dossierResponseSchema = z.object({
  background_summary: z.string(),
  candidate_relevance: z.string(),
  recommended_project: z.string().default(''),
  outreach_angle: z.string(),
  what_to_mention: z.array(z.string()).default([]),
  uncertainties: z.array(z.string()).default([]),
});