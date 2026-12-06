import { pool } from '../../config/db.js';

export function parsePgVector(vecText) {
  if (!vecText || typeof vecText !== 'string') return null;
  const trimmed = vecText.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  const nums = trimmed
    .slice(1, -1)
    .split(',')
    .map((n) => Number(n));
  return nums.length > 0 && nums.every((n) => Number.isFinite(n)) ? nums : null;
}

export function toPgVectorLiteral(vec) {
  if (!Array.isArray(vec) || vec.length === 0) return null;
  return `[${vec.map((v) => Number(v)).join(',')}]`;
}

export async function loadCandidateForMatching(userId) {
  const pRes = await pool.query(
    `SELECT id, user_id, headline, skills, demonstrated_skills, technologies,
            interests, inferred_interests, preferred_roles, experience,
            embedding::text AS embedding_text
     FROM candidate_profiles
     WHERE user_id = $1
     LIMIT 1`,
    [userId]
  );

  const profileRow = pRes.rows[0];
  if (!profileRow) return null;

  const projRes = await pool.query(
    `SELECT id, name, description, technologies, embedding::text AS embedding_text
     FROM candidate_projects
     WHERE profile_id = $1
     ORDER BY created_at ASC`,
    [profileRow.id]
  );

  return {
    id: profileRow.id,
    headline: profileRow.headline || '',
    skills: profileRow.skills || [],
    demonstratedSkills: profileRow.demonstrated_skills || [],
    technologies: profileRow.technologies || [],
    interests: profileRow.interests || [],
    inferredInterests: profileRow.inferred_interests || [],
    preferredRoles: profileRow.preferred_roles || [],
    experience: profileRow.experience || [],
    embedding: parsePgVector(profileRow.embedding_text),
    projects: projRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      technologies: r.technologies || [],
      embedding: parsePgVector(r.embedding_text),
    })),
  };
}

export async function loadStartupsForMatching() {
  const res = await pool.query(
    `SELECT id, name, industry, description, product, problem_solved,
            technologies, location, hiring_status, verification_status,
            embedding::text AS embedding_text
     FROM startups
     WHERE verification_status <> 'rejected'
     ORDER BY created_at DESC`
  );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    industry: r.industry || '',
    description: r.description || '',
    product: r.product || '',
    problemSolved: r.problem_solved || '',
    technologies: r.technologies || [],
    location: r.location || '',
    hiringStatus: r.hiring_status,
    embedding: parsePgVector(r.embedding_text),
  }));
}

/**
 * Persists computed nomic-embed-text vectors into pgvector columns via Express.
 */
export async function saveComputedEmbeddings({
  profileId,
  profileVec = null,
  projectVecs = [],
  startupVecs = [],
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (profileVec) {
      await client.query(
        `UPDATE candidate_profiles SET embedding = $1::vector WHERE id = $2`,
        [toPgVectorLiteral(profileVec), profileId]
      );
    }

    for (const item of projectVecs) {
      await client.query(
        `UPDATE candidate_projects SET embedding = $1::vector WHERE id = $2`,
        [toPgVectorLiteral(item.vec), item.id]
      );
    }

    for (const item of startupVecs) {
      await client.query(
        `UPDATE startups SET embedding = $1::vector WHERE id = $2`,
        [toPgVectorLiteral(item.vec), item.id]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function saveStartupMatches(profileId, userId, matchItems) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const m of matchItems) {
      await client.query(
        `INSERT INTO matches (
           profile_id, startup_id, relevant_project_id, score,
           score_breakdown, explanation, evidence_used
         )
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb)
         ON CONFLICT (profile_id, startup_id) DO UPDATE SET
           relevant_project_id = EXCLUDED.relevant_project_id,
           score = EXCLUDED.score,
           score_breakdown = EXCLUDED.score_breakdown,
           explanation = EXCLUDED.explanation,
           evidence_used = EXCLUDED.evidence_used`,
        [
          profileId,
          m.startupId,
          m.relevantProjectId || null,
          m.score,
          JSON.stringify(m.scoreBreakdown || {}),
          m.explanation || '',
          JSON.stringify(m.evidenceUsed || []),
        ]
      );
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'candidate_profile', $2, 'matches_computed', $3::jsonb)`,
      [userId, profileId, JSON.stringify({ matchCount: matchItems.length })]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return listMatchesByProfileId(profileId);
}

export async function listMatchesByProfileId(profileId) {
  const res = await pool.query(
    `SELECT m.*,
            s.name AS startup_name,
            s.domain AS startup_domain,
            s.industry AS startup_industry,
            s.location AS startup_location,
            s.hiring_status AS startup_hiring_status,
            s.verification_status AS startup_verification_status,
            cp.name AS relevant_project_name
     FROM matches m
     JOIN startups s ON s.id = m.startup_id
     LEFT JOIN candidate_projects cp ON cp.id = m.relevant_project_id
     WHERE m.profile_id = $1
     ORDER BY m.score DESC`,
    [profileId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    startupId: r.startup_id,
    startupName: r.startup_name,
    startupDomain: r.startup_domain,
    startupIndustry: r.startup_industry || '',
    startupLocation: r.startup_location || '',
    startupHiringStatus: r.startup_hiring_status,
    startupVerificationStatus: r.startup_verification_status,
    relevantProjectId: r.relevant_project_id || null,
    relevantProjectName: r.relevant_project_name || null,
    score: Number(r.score),
    scoreBreakdown: r.score_breakdown || {},
    explanation: r.explanation || '',
    evidenceUsed: r.evidence_used || [],
    updatedAt: r.updated_at,
  }));
}
