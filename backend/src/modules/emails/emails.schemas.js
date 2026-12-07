import { z } from 'zod';

export const emailIdParamSchema = z.string().uuid('Valid message UUID is required');
export const conversationIdParamSchema = z.string().uuid('Valid conversation UUID is required');

export const syncRepliesBodySchema = z.object({
  sinceDays: z.coerce.number().int().min(1).max(30).optional().default(7),
});

export const PIPELINE_STATUSES = ['draft', 'contacted', 'replied', 'meeting_set', 'completed'];

export const updateConversationStatusSchema = z.object({
  status: z.enum(PIPELINE_STATUSES),
});

export const generateEmailBodySchema = z.object({
  founderId: z.string().uuid('Valid founder UUID is required'),
  contactType: z.enum(['founder', 'recruiter', 'senior_engineer']).optional(),
  outreachPurpose: z
    .enum(['cold_outreach', 'referral', 'coffee_chat'])
    .optional()
    .default('cold_outreach'),
  contactEmail: z.string().trim().email().optional(),
});

export const updateEmailDraftSchema = z.object({
  subject: z.string().trim().min(1, 'Subject is required').max(300),
  body: z.string().trim().min(20, 'Email body is too short').max(5000),
});

export const aiEmailGenerateResponseSchema = z.object({
  subject: z.string().min(1),
  body: z.string().min(1),
  explanation: z.object({
    selected_project: z.string().default(''),
    outreach_angle: z.string().default(''),
    contact_type: z.enum(['founder', 'recruiter', 'senior_engineer']),
    outreach_purpose: z.enum(['cold_outreach', 'referral', 'coffee_chat']),
    founder_fact_used: z.string().default(''),
    startup_fact_used: z.string().default(''),
    job_opening_mentioned: z.boolean().default(false),
  }),
  validation: z.object({
    valid: z.boolean(),
    word_count: z.number().int(),
    in_target_range: z.boolean(),
    job_opening_mentioned: z.boolean(),
    warnings: z.array(z.string()).default([]),
    errors: z.array(z.string()).default([]),
  }),
});

export const aiEmailValidateResponseSchema = z.object({
  valid: z.boolean(),
  word_count: z.number().int(),
  in_target_range: z.boolean(),
  job_opening_mentioned: z.boolean(),
  warnings: z.array(z.string()).default([]),
  errors: z.array(z.string()).default([]),
});
