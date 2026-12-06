import { z } from 'zod';

export const uuidParamSchema = z.string().uuid('Valid startup UUID is required');

export const ingestYcSchema = z.object({
  limit: z.number().int().min(1).max(50).optional().default(15),
  useLlm: z.boolean().optional().default(true),
});

export const ingestManualSchema = z.object({
  name: z.string().trim().min(1, 'Startup name is required').max(255),
  website: z.string().trim().min(3, 'Website URL is required').max(500),
  source: z.string().trim().min(1).max(120).optional().default('manual'),
  sourceUrl: z.string().trim().max(500).optional().default(''),
  seedDescription: z.string().trim().max(1500).optional().default(''),
  seedIndustry: z.string().trim().max(255).optional().default(''),
  seedLocation: z.string().trim().max(255).optional().default(''),
  useLlm: z.boolean().optional().default(true),
});

export const updateStartupStatusSchema = z.object({
  verificationStatus: z.enum(['verified', 'probable', 'pending', 'rejected']),
});

export const extractedStartupSchema = z.object({
  name: z.string().min(1),
  normalized_name: z.string().min(1),
  website: z.string().min(1),
  domain: z.string().min(1),
  industry: z.string().default(''),
  description: z.string().default(''),
  product: z.string().default(''),
  problem_solved: z.string().default(''),
  technologies: z.array(z.string()).default([]),
  location: z.string().default(''),
  source: z.string().min(1),
  source_url: z.string().min(1),
  hiring_status: z.enum(['verified_open', 'uncertain', 'none_found', 'unknown']),
  job_opening_url: z.string().nullable().optional(),
  verification_status: z.enum(['verified', 'probable', 'pending', 'rejected']),
  website_accessible: z.boolean(),
  robots_allowed: z.boolean(),
  evidence: z
    .array(
      z.object({
        source_url: z.string().min(1),
        claim: z.string().min(1),
        snippet: z.string().default(''),
      })
    )
    .default([]),
  warnings: z.array(z.string()).default([]),
});