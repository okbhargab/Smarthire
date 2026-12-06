import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parsedResumeResponseSchema } from '../src/modules/profile/profile.schemas.js';

describe('Phase 2 Express FastAPI resume validation', () => {
  it('accepts a valid FastAPI resume parse payload', () => {
    const result = parsedResumeResponseSchema.safeParse({
      headline: 'CS Undergrad',
      education: [{ institution: 'IIT Jodhpur', degree: 'B.Tech', year: '2024 - Present' }],
      skills: ['Python', 'PostgreSQL'],
      demonstrated_skills: ['FastAPI', 'React'],
      experience: [],
      projects: [
        {
          name: 'Proofr',
          description: 'Outreach engine',
          technologies: ['FastAPI', 'Express'],
          evidence_text: 'Built Proofr',
        },
      ],
      interests: ['Distributed Systems'],
      inferred_interests: ['Developer Tools'],
      preferred_roles: ['Founding Engineer'],
      technologies: ['Python', 'FastAPI'],
      extraction_evidence: [
        { field: 'skills', claim: 'Python', snippet: 'Languages: Python' },
      ],
      raw_text: '--- Page 1 ---\nSample resume text',
      page_count: 1,
      warnings: [],
    });
    assert.equal(result.success, true);
  });

  it('rejects incomplete AI responses missing raw_text or page_count', () => {
    const result = parsedResumeResponseSchema.safeParse({
      skills: ['Python'],
    });
    assert.equal(result.success, false);
  });
});