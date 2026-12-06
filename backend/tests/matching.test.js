import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  matchExplainResponseSchema,
  matchScoreResponseSchema,
  runMatchingSchema,
} from '../src/modules/matching/matching.schemas.js';
import { parsePgVector, toPgVectorLiteral } from '../src/modules/matching/matching.repository.js';

describe('Phase 5 Matching schemas and pgvector helpers', () => {
  it('validates configurable weights summing to 1.0 and rejects invalid sums', () => {
    assert.equal(
      runMatchingSchema.safeParse({
        weights: { domain: 0.3, skill: 0.3, project: 0.2, role: 0.1, experience: 0.1 },
        explainTopN: 5,
      }).success,
      true
    );

    assert.equal(
      runMatchingSchema.safeParse({
        weights: { domain: 0.5, skill: 0.5, project: 0.5, role: 0.1, experience: 0.1 },
      }).success,
      false
    );
  });

  it('round-trips pgvector literals cleanly', () => {
    const literal = toPgVectorLiteral([0.1, -0.25, 0.5]);
    assert.equal(literal, '[0.1,-0.25,0.5]');
    assert.deepEqual(parsePgVector(literal), [0.1, -0.25, 0.5]);
  });

  it('validates FastAPI score and explain responses', () => {
    const scoreOk = matchScoreResponseSchema.safeParse({
      results: [
        {
          startup_id: '50b38a6f-2665-47f7-9bbd-cca94a4b0467',
          score: 68.5,
          score_breakdown: {
            domain: 70,
            skill: 75,
            project: 65,
            role: 60,
            experience: 65,
            semantic_similarity: 0.72,
            matched_skills: ['Python'],
            weights_used: { domain: 0.25, skill: 0.25, project: 0.25, role: 0.15, experience: 0.1 },
          },
          best_project_id: null,
          best_project_name: 'Thehro',
          evidence_used: ['Matched skills: Python'],
        },
      ],
    });
    assert.equal(scoreOk.success, true);

    const explainOk = matchExplainResponseSchema.safeParse({
      explanation: 'Strong backend fit.',
      key_reasons: ['Python overlap'],
      speculative_note: 'Speculative outreach',
    });
    assert.equal(explainOk.success, true);
  });
});
