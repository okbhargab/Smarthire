import { pool } from '../../config/db.js';

function mapProjectRow(row) {
  return {
    id: row.id,
    profileId: row.profile_id,
    name: row.name,
    description: row.description,
    technologies: row.technologies || [],
    evidenceText: row.evidence_text || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProfileRow(row, projects = []) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    headline: row.headline || '',
    education: row.education || [],
    skills: row.skills || [],
    demonstratedSkills: row.demonstrated_skills || [],
    experience: row.experience || [],
    interests: row.interests || [],
    inferredInterests: row.inferred_interests || [],
    preferredRoles: row.preferred_roles || [],
    technologies: row.technologies || [],
    rawResumePath: row.raw_resume_path || null,
    extractionEvidence: row.extraction_evidence || [],
    profileConfirmed: Boolean(row.profile_confirmed),
    projects,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getProfileByUserId(userId) {
  const profileRes = await pool.query(
    `SELECT id, user_id, headline, education, skills, demonstrated_skills, experience,
            interests, inferred_interests, preferred_roles, technologies,
            raw_resume_path, extraction_evidence, profile_confirmed, created_at, updated_at
     FROM candidate_profiles
     WHERE user_id = $1
     LIMIT 1`,
    [userId]
  );

  const profileRow = profileRes.rows[0];
  if (!profileRow) return null;

  const projectsRes = await pool.query(
    `SELECT id, profile_id, name, description, technologies, evidence_text, created_at, updated_at
     FROM candidate_projects
     WHERE profile_id = $1
     ORDER BY created_at ASC`,
    [profileRow.id]
  );

  return mapProfileRow(profileRow, projectsRes.rows.map(mapProjectRow));
}

const PROFILE_JSON_COLUMNS = [
  ['education', 'education'],
  ['skills', 'skills'],
  ['demonstratedSkills', 'demonstrated_skills'],
  ['experience', 'experience'],
  ['interests', 'interests'],
  ['inferredInterests', 'inferred_interests'],
  ['preferredRoles', 'preferred_roles'],
  ['technologies', 'technologies'],
  ['extractionEvidence', 'extraction_evidence'],
];

/**
 * Updates candidate profile fields (and optionally replaces candidate_projects) inside a transaction.
 */
export async function updateProfileByUserId(userId, updates) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let profileRes = await client.query(
      `SELECT id FROM candidate_profiles WHERE user_id = $1 LIMIT 1`,
      [userId]
    );

    if (!profileRes.rows[0]) {
      profileRes = await client.query(
        `INSERT INTO candidate_profiles (user_id) VALUES ($1) RETURNING id`,
        [userId]
      );
    }

    const profileId = profileRes.rows[0].id;
    const setClauses = [];
    const params = [];

    if (updates.headline !== undefined) {
      params.push(updates.headline);
      setClauses.push(`headline = $${params.length}`);
    }
    if (updates.profileConfirmed !== undefined) {
      params.push(updates.profileConfirmed);
      setClauses.push(`profile_confirmed = $${params.length}`);
    }

    for (const [jsKey, dbCol] of PROFILE_JSON_COLUMNS) {
      if (updates[jsKey] !== undefined) {
        params.push(JSON.stringify(updates[jsKey]));
        setClauses.push(`${dbCol} = $${params.length}::jsonb`);
      }
    }

    if (setClauses.length > 0) {
      params.push(profileId);
      await client.query(
        `UPDATE candidate_profiles
         SET ${setClauses.join(', ')}
         WHERE id = $${params.length}`,
        params
      );
    }

    if (Array.isArray(updates.projects)) {
      await client.query(`DELETE FROM candidate_projects WHERE profile_id = $1`, [profileId]);
      for (const proj of updates.projects) {
        await client.query(
          `INSERT INTO candidate_projects (profile_id, name, description, technologies, evidence_text)
           VALUES ($1, $2, $3, $4::jsonb, $5)`,
          [
            profileId,
            proj.name,
            proj.description || '',
            JSON.stringify(proj.technologies || []),
            proj.evidenceText || '',
          ]
        );
      }
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'candidate_profile', $2, 'profile_updated', $3::jsonb)`,
      [userId, profileId, JSON.stringify({ updatedFields: Object.keys(updates) })]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getProfileByUserId(userId);
}

/**
 * Persists a validated FastAPI resume parse response, projects, and evidence snippets.
 */
export async function saveParsedResumeByUserId(userId, { rawResumePath, parsed, originalFilename }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let profileRes = await client.query(
      `SELECT id FROM candidate_profiles WHERE user_id = $1 LIMIT 1`,
      [userId]
    );

    if (!profileRes.rows[0]) {
      profileRes = await client.query(
        `INSERT INTO candidate_profiles (user_id) VALUES ($1) RETURNING id`,
        [userId]
      );
    }

    const profileId = profileRes.rows[0].id;

    await client.query(
      `UPDATE candidate_profiles
       SET headline = $1,
           education = $2::jsonb,
           skills = $3::jsonb,
           demonstrated_skills = $4::jsonb,
           experience = $5::jsonb,
           interests = $6::jsonb,
           inferred_interests = $7::jsonb,
           preferred_roles = $8::jsonb,
           technologies = $9::jsonb,
           raw_resume_path = $10,
           raw_resume_text = $11,
           extraction_evidence = $12::jsonb,
           profile_confirmed = FALSE
       WHERE id = $13`,
      [
        parsed.headline,
        JSON.stringify(parsed.education),
        JSON.stringify(parsed.skills),
        JSON.stringify(parsed.demonstrated_skills),
        JSON.stringify(parsed.experience),
        JSON.stringify(parsed.interests),
        JSON.stringify(parsed.inferred_interests),
        JSON.stringify(parsed.preferred_roles),
        JSON.stringify(parsed.technologies),
        rawResumePath,
        parsed.raw_text,
        JSON.stringify(parsed.extraction_evidence),
        profileId,
      ]
    );

    await client.query(`DELETE FROM candidate_projects WHERE profile_id = $1`, [profileId]);
    for (const proj of parsed.projects) {
      await client.query(
        `INSERT INTO candidate_projects (profile_id, name, description, technologies, evidence_text)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [
          profileId,
          proj.name,
          proj.description || '',
          JSON.stringify(proj.technologies || []),
          proj.evidence_text || '',
        ]
      );
    }

    await client.query(
      `DELETE FROM evidence_sources
       WHERE entity_type = 'candidate_profile' AND entity_id = $1`,
      [profileId]
    );

    const sourceLabel = `resume://${originalFilename || 'uploaded.pdf'}`;
    for (const ev of parsed.extraction_evidence) {
      await client.query(
        `INSERT INTO evidence_sources (entity_type, entity_id, source_url, claim, snippet)
         VALUES ('candidate_profile', $1, $2, $3, $4)`,
        [profileId, sourceLabel, `${ev.field}: ${ev.claim}`, ev.snippet]
      );
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'candidate_profile', $2, 'resume_parsed', $3::jsonb)`,
      [
        userId,
        profileId,
        JSON.stringify({
          filename: originalFilename || 'uploaded.pdf',
          projectCount: parsed.projects.length,
          skillCount: parsed.skills.length,
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getProfileByUserId(userId);
}