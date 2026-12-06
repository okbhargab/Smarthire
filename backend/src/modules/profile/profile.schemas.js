import { z } from 'zod';

const stringList = z.array(z.string().trim().min(1).max(160)).max(100);

const projectInputSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(255),
  description: z.string().trim().max(3000).optional().default(''),
  technologies: stringList.optional().default([]),
  evidenceText: z.string().trim().max(2000).optional().default(''),
});

export const updateProfileSchema = z.object({
  headline: z.string().trim().max(255).optional(),
  education: z.array(z.union([z.string().trim().min(1), z.record(z.unknown())])).max(30).optional(),
  skills: stringList.optional(),
  demonstratedSkills: stringList.optional(),
  experience: z.array(z.union([z.string().trim().min(1), z.record(z.unknown())])).max(40).optional(),
  interests: stringList.optional(),
  inferredInterests: stringList.optional(),
  preferredRoles: stringList.optional(),
  technologies: stringList.optional(),
  profileConfirmed: z.boolean().optional(),
  projects: z.array(projectInputSchema).max(30).optional(),
});

export const parsedResumeResponseSchema = z.object({
  headline: z.string().default(''),
  education: z.array(z.record(z.unknown())).default([]),
  skills: z.array(z.string()).default([]),
  demonstrated_skills: z.array(z.string()).default([]),
  experience: z.array(z.record(z.unknown())).default([]),
  projects: z
    .array(
      z.object({
        name: z.string().min(1),
        description: z.string().default(''),
        technologies: z.array(z.string()).default([]),
        evidence_text: z.string().default(''),
      })
    )
    .default([]),
  interests: z.array(z.string()).default([]),
  inferred_interests: z.array(z.string()).default([]),
  preferred_roles: z.array(z.string()).default([]),
  technologies: z.array(z.string()).default([]),
  extraction_evidence: z
    .array(
      z.object({
        field: z.string(),
        claim: z.string(),
        snippet: z.string(),
      })
    )
    .default([]),
  raw_text: z.string().min(1),
  page_count: z.number().int().positive(),
  warnings: z.array(z.string()).default([]),
});