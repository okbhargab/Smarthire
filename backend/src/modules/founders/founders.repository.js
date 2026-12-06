import { pool } from '../../config/db.js';

function mapContactRow(row) {
  return {
    id: row.id,
    founderId: row.founder_id,
    email: row.email,
    sourceUrl: row.source_url || '',
    discoveryMethod: row.discovery_method,
    verificationStatus: row.verification_status,
    confidenceScore: Number(row.confidence_score || 0),
    syntaxValid: Boolean(row.syntax_valid),
    mxValid: Boolean(row.mx_valid),
    checkDetails: row.check_details || {},
    lastCheckedAt: row.last_checked_at,
  };
}

function mapFounderRow(row, contacts = []) {
  return {
    id: row.id,
    startupId: row.startup_id,
    name: row.name,
    role: row.role,
    contactType: row.contact_type || 'founder',
    profileUrl: row.profile_url || null,
    bio: row.bio || '',
    background: row.background || {},
    identityStatus: row.identity_status,
    identityConfidence: Number(row.identity_confidence || 0),
    lastCheckedAt: row.last_checked_at,
    contacts,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listFoundersByStartupId(startupId) {
  const foundersRes = await pool.query(
    `SELECT * FROM founders WHERE startup_id = $1 ORDER BY identity_confidence DESC, created_at ASC`,
    [startupId]
  );

  const founderIds = foundersRes.rows.map((f) => f.id);
  const contactsByFounder = new Map();

  if (founderIds.length > 0) {
    const contactsRes = await pool.query(
      `SELECT * FROM founder_contacts
       WHERE founder_id = ANY($1::uuid[])
       ORDER BY confidence_score DESC, created_at ASC`,
      [founderIds]
    );
    for (const c of contactsRes.rows) {
      if (!contactsByFounder.has(c.founder_id)) {
        contactsByFounder.set(c.founder_id, []);
      }
      contactsByFounder.get(c.founder_id).push(mapContactRow(c));
    }
  }

  return foundersRes.rows.map((f) => mapFounderRow(f, contactsByFounder.get(f.id) || []));
}

/**
 * Upserts discovered founders, evidence_sources, and founder_contacts inside a transaction.
 */
export async function saveDiscoveredFounders(startupId, foundersList, userId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const person of foundersList) {
      const existingRes = await client.query(
        `SELECT id FROM founders
         WHERE startup_id = $1 AND LOWER(name) = LOWER($2)
         LIMIT 1`,
        [startupId, person.name]
      );

      let founderId;
      if (existingRes.rows[0]) {
        founderId = existingRes.rows[0].id;
        await client.query(
          `UPDATE founders
           SET role = $1,
               contact_type = $2,
               profile_url = COALESCE($3, profile_url),
               bio = CASE WHEN $4 <> '' THEN $4 ELSE bio END,
               background = background || $5::jsonb,
               identity_status = $6,
               identity_confidence = $7,
               last_checked_at = NOW()
           WHERE id = $8`,
          [
            person.role,
            person.contact_type,
            person.profile_url || null,
            person.bio || '',
            JSON.stringify(person.background || {}),
            person.identity_status,
            person.identity_confidence,
            founderId,
          ]
        );
      } else {
        const insertRes = await client.query(
          `INSERT INTO founders (
             startup_id, name, role, contact_type, profile_url, bio,
             background, identity_status, identity_confidence, last_checked_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, NOW())
           RETURNING id`,
          [
            startupId,
            person.name,
            person.role,
            person.contact_type,
            person.profile_url || null,
            person.bio || '',
            JSON.stringify(person.background || {}),
            person.identity_status,
            person.identity_confidence,
          ]
        );
        founderId = insertRes.rows[0].id;
      }

      await client.query(
        `DELETE FROM evidence_sources WHERE entity_type = 'founder' AND entity_id = $1`,
        [founderId]
      );
      for (const ev of person.evidence || []) {
        await client.query(
          `INSERT INTO evidence_sources (entity_type, entity_id, source_url, claim, snippet)
           VALUES ('founder', $1, $2, $3, $4)`,
          [founderId, ev.source_url, ev.claim, ev.snippet || '']
        );
      }

      for (const c of person.contacts || []) {
        await client.query(
          `INSERT INTO founder_contacts (
             founder_id, email, source_url, discovery_method, verification_status,
             confidence_score, syntax_valid, mx_valid, check_details, last_checked_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())
           ON CONFLICT (founder_id, email) DO UPDATE SET
             source_url = EXCLUDED.source_url,
             discovery_method = EXCLUDED.discovery_method,
             verification_status = EXCLUDED.verification_status,
             confidence_score = EXCLUDED.confidence_score,
             syntax_valid = EXCLUDED.syntax_valid,
             mx_valid = EXCLUDED.mx_valid,
             check_details = EXCLUDED.check_details,
             last_checked_at = NOW()`,
          [
            founderId,
            c.email,
            c.source_url || null,
            c.discovery_method,
            c.verification_status,
            c.confidence_score,
            c.syntax_valid,
            c.mx_valid,
            JSON.stringify(c.check_details || {}),
          ]
        );
      }
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'startup', $2, 'founders_discovered', $3::jsonb)`,
      [userId || null, startupId, JSON.stringify({ founderCount: foundersList.length })]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return listFoundersByStartupId(startupId);
}

export async function getFounderDossierById(founderId) {
  const fRes = await pool.query(
    `SELECT * FROM founders WHERE id = $1 LIMIT 1`,
    [founderId]
  );
  const founderRow = fRes.rows[0];
  if (!founderRow) return null;

  const [startupRes, contactsRes, founderEvRes, startupEvRes] = await Promise.all([
    pool.query(`SELECT * FROM startups WHERE id = $1 LIMIT 1`, [founderRow.startup_id]),
    pool.query(
      `SELECT * FROM founder_contacts WHERE founder_id = $1 ORDER BY confidence_score DESC, created_at ASC`,
      [founderId]
    ),
    pool.query(
      `SELECT id, source_url, claim, snippet, collected_at
       FROM evidence_sources
       WHERE entity_type = 'founder' AND entity_id = $1
       ORDER BY collected_at DESC`,
      [founderId]
    ),
    pool.query(
      `SELECT id, source_url, claim, snippet, collected_at
       FROM evidence_sources
       WHERE entity_type = 'startup' AND entity_id = $1
       ORDER BY collected_at DESC`,
      [founderRow.startup_id]
    ),
  ]);

  const s = startupRes.rows[0];
  return {
    founder: mapFounderRow(founderRow, contactsRes.rows.map(mapContactRow)),
    startup: s
      ? {
          id: s.id,
          name: s.name,
          website: s.website,
          domain: s.domain,
          industry: s.industry || '',
          description: s.description || '',
          product: s.product || '',
          problemSolved: s.problem_solved || '',
          technologies: s.technologies || [],
          location: s.location || '',
          hiringStatus: s.hiring_status,
          jobOpeningUrl: s.job_opening_url || null,
          verificationStatus: s.verification_status,
        }
      : null,
    evidence: founderEvRes.rows.map((e) => ({
      id: e.id,
      sourceUrl: e.source_url,
      claim: e.claim,
      snippet: e.snippet || '',
      collectedAt: e.collected_at,
    })),
    startupEvidence: startupEvRes.rows.map((e) => ({
      id: e.id,
      sourceUrl: e.source_url,
      claim: e.claim,
      snippet: e.snippet || '',
      collectedAt: e.collected_at,
    })),
    dossier: founderRow.background?.dossier || null,
  };
}

export async function saveFounderDossier(founderId, dossier, userId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE founders
       SET background = background || $1::jsonb
       WHERE id = $2`,
      [JSON.stringify({ dossier }), founderId]
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'founder', $2, 'dossier_generated', '{}'::jsonb)`,
      [userId || null, founderId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}