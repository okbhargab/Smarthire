import { pool } from '../../config/db.js';
import { listFoundersByStartupId } from '../founders/founders.repository.js';

function mapStartupRow(row) {
  return {
    id: row.id,
    name: row.name,
    normalizedName: row.normalized_name,
    website: row.website,
    domain: row.domain,
    industry: row.industry || '',
    description: row.description || '',
    product: row.product || '',
    problemSolved: row.problem_solved || '',
    technologies: row.technologies || [],
    location: row.location || '',
    source: row.source,
    sourceUrl: row.source_url,
    hiringStatus: row.hiring_status,
    jobOpeningUrl: row.job_opening_url || null,
    verificationStatus: row.verification_status,
    lastCheckedAt: row.last_checked_at,
    founderCount: Number(row.founder_count || 0),
    evidenceCount: Number(row.evidence_count || 0),
    matchScore: row.match_score !== null && row.match_score !== undefined ? Number(row.match_score) : null,
    matchBreakdown: row.match_breakdown || null,
    matchExplanation: row.match_explanation || '',
    relevantProjectName: row.relevant_project_name || null,
    matchEvidence: row.match_evidence || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listStartups({ q = '', industry = '', verificationStatus = '', userId = null } = {}) {
  const conditions = [];
  const params = [];

  if (userId) {
    params.push(userId);
  }
  const userParamIdx = userId ? 1 : null;

  if (q.trim()) {
    params.push(`%${q.trim()}%`);
    conditions.push(
      `(s.name ILIKE $${params.length} OR s.domain ILIKE $${params.length} OR COALESCE(s.description, '') ILIKE $${params.length} OR COALESCE(s.industry, '') ILIKE $${params.length})`
    );
  }

  if (industry.trim()) {
    params.push(`%${industry.trim()}%`);
    conditions.push(`COALESCE(s.industry, '') ILIKE $${params.length}`);
  }

  if (verificationStatus.trim()) {
    params.push(verificationStatus.trim());
    conditions.push(`s.verification_status = $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const matchJoin = userParamIdx
    ? `LEFT JOIN candidate_profiles cp_user ON cp_user.user_id = $${userParamIdx}
       LEFT JOIN matches m ON m.startup_id = s.id AND m.profile_id = cp_user.id
       LEFT JOIN candidate_projects rel_proj ON rel_proj.id = m.relevant_project_id`
    : '';
  const matchSelect = userParamIdx
    ? `m.score AS match_score,
       m.score_breakdown AS match_breakdown,
       m.explanation AS match_explanation,
       m.evidence_used AS match_evidence,
       rel_proj.name AS relevant_project_name,`
    : `NULL::numeric AS match_score,
       NULL::jsonb AS match_breakdown,
       NULL::text AS match_explanation,
       NULL::jsonb AS match_evidence,
       NULL::text AS relevant_project_name,`;

  const result = await pool.query(
    `SELECT s.*,
            ${matchSelect}
            (SELECT COUNT(*) FROM founders f WHERE f.startup_id = s.id) AS founder_count,
            (SELECT COUNT(*) FROM evidence_sources e WHERE e.entity_type = 'startup' AND e.entity_id = s.id) AS evidence_count
     FROM startups s
     ${matchJoin}
     ${whereClause}
     ORDER BY
       COALESCE(m.score, -1) DESC,
       CASE s.verification_status
         WHEN 'verified' THEN 1
         WHEN 'probable' THEN 2
         WHEN 'pending' THEN 3
         ELSE 4
       END,
       s.created_at DESC`,
    params
  );

  return result.rows.map(mapStartupRow);
}

export async function getStartupById(id) {
  const startupRes = await pool.query(
    `SELECT s.*,
            (SELECT COUNT(*) FROM founders f WHERE f.startup_id = s.id) AS founder_count,
            (SELECT COUNT(*) FROM evidence_sources e WHERE e.entity_type = 'startup' AND e.entity_id = s.id) AS evidence_count
     FROM startups s
     WHERE s.id = $1
     LIMIT 1`,
    [id]
  );

  const row = startupRes.rows[0];
  if (!row) return null;

  const evidenceRes = await pool.query(
    `SELECT id, source_url, claim, snippet, collected_at
     FROM evidence_sources
     WHERE entity_type = 'startup' AND entity_id = $1
     ORDER BY collected_at DESC`,
    [id]
  );

  const founders = await listFoundersByStartupId(id);

  return {
    startup: mapStartupRow(row),
    evidence: evidenceRes.rows.map((e) => ({
      id: e.id,
      sourceUrl: e.source_url,
      claim: e.claim,
      snippet: e.snippet || '',
      collectedAt: e.collected_at,
    })),
    founders,
  };
}

/**
 * Inserts a verified startup if its normalized domain is not yet present.
 * Returns { status: 'duplicate' | 'accepted', startup }.
 */
export async function insertStartupIfNew(extracted, userId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(
      `SELECT * FROM startups WHERE domain = $1 LIMIT 1`,
      [extracted.domain]
    );
    if (existing.rows[0]) {
      await client.query('COMMIT');
      return { status: 'duplicate', startup: mapStartupRow(existing.rows[0]) };
    }

    const insertRes = await client.query(
      `INSERT INTO startups (
         name, normalized_name, website, domain, industry, description, product,
         problem_solved, technologies, location, source, source_url, hiring_status,
         job_opening_url, verification_status, last_checked_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, NOW())
       RETURNING *`,
      [
        extracted.name,
        extracted.normalized_name,
        extracted.website,
        extracted.domain,
        extracted.industry || null,
        extracted.description || null,
        extracted.product || null,
        extracted.problem_solved || null,
        JSON.stringify(extracted.technologies || []),
        extracted.location || null,
        extracted.source,
        extracted.source_url,
        extracted.hiring_status,
        extracted.job_opening_url || null,
        extracted.verification_status,
      ]
    );

    const startupRow = insertRes.rows[0];

    for (const ev of extracted.evidence || []) {
      await client.query(
        `INSERT INTO evidence_sources (entity_type, entity_id, source_url, claim, snippet)
         VALUES ('startup', $1, $2, $3, $4)`,
        [startupRow.id, ev.source_url, ev.claim, ev.snippet || '']
      );
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'startup', $2, 'startup_ingested', $3::jsonb)`,
      [
        userId || null,
        startupRow.id,
        JSON.stringify({
          domain: startupRow.domain,
          source: startupRow.source,
          verificationStatus: startupRow.verification_status,
        }),
      ]
    );

    await client.query('COMMIT');
    return { status: 'accepted', startup: mapStartupRow(startupRow) };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateStartupStatus(id, verificationStatus, userId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `UPDATE startups
       SET verification_status = $1, last_checked_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [verificationStatus, id]
    );
    if (!res.rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'startup', $2, 'startup_status_updated', $3::jsonb)`,
      [userId || null, id, JSON.stringify({ verificationStatus })]
    );

    await client.query('COMMIT');
    return mapStartupRow(res.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function findStartupByDomain(domain) {
  const res = await pool.query(`SELECT * FROM startups WHERE domain = $1 LIMIT 1`, [domain]);
  return res.rows[0] ? mapStartupRow(res.rows[0]) : null;
}