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