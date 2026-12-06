import { z } from 'zod';

export const weightsSchema = z
  .object({
    domain: z.number().min(0).max(1).default(0.25),
    skill: z.number().min(0).max(1).default(0.25),
    project: z.number().min(0).max(1).default(0.25),
    role: z.number().min(0).max(1).default(0.15),
    experience: z.number().min(0).max(1).default(0.1),
  })
  .refine(
    (w) => Math.abs(w.domain + w.skill + w.project + w.role + w.experience - 1.0) <= 0.01,
    { message: 'Matching weights must sum to 1.0' }
  );

export const runMatchingSchema = z.object({
  weights: weightsSchema.optional(),
  explainTopN: z.number().int().min(0).max(15).optional().default(5),
});

export const matchScoreResponseSchema = z.object({
  results: z.array(
    z.object({
      startup_id: z.string().uuid(),
      score: z.number().min(0).max(100),
      score_breakdown: z.object({
        domain: z.number(),
        skill: z.number(),
        project: z.number(),
        role: z.number(),
        experience: z.number(),
        semantic_similarity: z.number(),
        matched_skills: z.array(z.string()).default([]),
        weights_used: z.record(z.number()),
      }),
      best_project_id: z.string().nullable().optional(),
      best_project_name: z.string().nullable().optional(),
      evidence_used: z.array(z.string()).default([]),
    })
  ),
});

export const matchExplainResponseSchema = z.object({
  explanation: z.string(),
  key_reasons: z.array(z.string()).default([]),
  speculative_note: z.string().default(''),
});
