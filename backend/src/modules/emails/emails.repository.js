import { pool } from '../../config/db.js';

export async function loadEmailGenerationContext(userId, founderId) {
  const fRes = await pool.query(
    `SELECT f.*, s.id AS s_id, s.name AS s_name, s.domain AS s_domain,
            s.industry AS s_industry, s.description AS s_description,
            s.product AS s_product, s.hiring_status AS s_hiring_status
     FROM founders f
     JOIN startups s ON s.id = f.startup_id
     WHERE f.id = $1
     LIMIT 1`,
    [founderId]
  );

  const founderRow = fRes.rows[0];
  if (!founderRow) return null;

  const [userRes, profileRes, contactsRes, evidenceRes] = await Promise.all([
    pool.query(`SELECT id, name, email FROM users WHERE id = $1 LIMIT 1`, [userId]),
    pool.query(
      `SELECT id, headline, skills, demonstrated_skills
       FROM candidate_profiles WHERE user_id = $1 LIMIT 1`,
      [userId]
    ),
    pool.query(
      `SELECT email, verification_status, confidence_score
       FROM founder_contacts
       WHERE founder_id = $1
       ORDER BY confidence_score DESC, created_at ASC`,
      [founderId]
    ),
    pool.query(
      `SELECT claim, snippet
       FROM evidence_sources
       WHERE (entity_type = 'founder' AND entity_id = $1)
          OR (entity_type = 'startup' AND entity_id = $2)
       ORDER BY collected_at DESC
       LIMIT 10`,
      [founderId, founderRow.s_id]
    ),
  ]);

  const user = userRes.rows[0];
  const profile = profileRes.rows[0] || null;

  let projects = [];
  let matchedProjectId = null;

  if (profile) {
    const [projRes, matchRes] = await Promise.all([
      pool.query(
        `SELECT id, name, description, technologies
         FROM candidate_projects
         WHERE profile_id = $1
         ORDER BY created_at ASC`,
        [profile.id]
      ),
      pool.query(
        `SELECT relevant_project_id
         FROM matches
         WHERE profile_id = $1 AND startup_id = $2
         LIMIT 1`,
        [profile.id, founderRow.s_id]
      ),
    ]);
    projects = projRes.rows;
    matchedProjectId = matchRes.rows[0]?.relevant_project_id || null;
  }

  const selectedProject =
    projects.find((p) => p.id === matchedProjectId) || projects[0] || null;
  const otherProjects = projects
    .filter((p) => p.id !== selectedProject?.id)
    .map((p) => p.name);

  return {
    user,
    profile,
    selectedProject,
    otherProjects,
    founder: {
      id: founderRow.id,
      name: founderRow.name,
      role: founderRow.role,
      contactType: founderRow.contact_type || 'founder',
      bio: founderRow.bio || '',
      dossier: founderRow.background?.dossier || null,
    },
    startup: {
      id: founderRow.s_id,
      name: founderRow.s_name,
      domain: founderRow.s_domain,
      industry: founderRow.s_industry || '',
      description: founderRow.s_description || '',
      product: founderRow.s_product || '',
      hiringStatus: founderRow.s_hiring_status || 'unknown',
    },
    contacts: contactsRes.rows,
    evidenceClaims: evidenceRes.rows.map((e) =>
      e.snippet ? `${e.claim}: ${e.snippet.slice(0, 180)}` : e.claim
    ),
  };
}

export async function createEmailDraft({
  userId,
  founderId,
  startupId,
  intendedEmail,
  actualTestRecipient,
  outreachAngle,
  personalisationEvidence,
  subject,
  body,
  evidenceUsed,
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let convRes = await client.query(
      `SELECT * FROM conversations
       WHERE user_id = $1 AND founder_id = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, founderId]
    );

    let conversation;
    if (convRes.rows[0]) {
      const updatedConv = await client.query(
        `UPDATE conversations
         SET intended_email = $1,
             actual_test_recipient = $2,
             outreach_angle = $3,
             personalisation_evidence = $4::jsonb,
             last_activity_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [
          intendedEmail,
          actualTestRecipient,
          outreachAngle,
          JSON.stringify(personalisationEvidence),
          convRes.rows[0].id,
        ]
      );
      conversation = updatedConv.rows[0];
    } else {
      const insertedConv = await client.query(
        `INSERT INTO conversations (
           user_id, founder_id, startup_id, status, intended_email,
           test_mode, actual_test_recipient, outreach_angle, personalisation_evidence, last_activity_at
         )
         VALUES ($1, $2, $3, 'draft', $4, TRUE, $5, $6, $7::jsonb, NOW())
         RETURNING *`,
        [
          userId,
          founderId,
          startupId,
          intendedEmail,
          actualTestRecipient,
          outreachAngle,
          JSON.stringify(personalisationEvidence),
        ]
      );
      conversation = insertedConv.rows[0];
    }

    const msgRes = await client.query(
      `INSERT INTO messages (
         conversation_id, direction, subject, body, status,
         intended_recipient, actual_recipient, evidence_used
       )
       VALUES ($1, 'outbound', $2, $3, 'draft', $4, $5, $6::jsonb)
       RETURNING *`,
      [
        conversation.id,
        subject,
        body,
        intendedEmail,
        actualTestRecipient,
        JSON.stringify(evidenceUsed),
      ]
    );

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'message', $2, 'email_draft_generated', $3::jsonb)`,
      [
        userId,
        msgRes.rows[0].id,
        JSON.stringify({ startupId, founderId, intendedEmail }),
      ]
    );

    await client.query('COMMIT');
    return { conversation, message: msgRes.rows[0] };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listConversationsWithMessages(userId) {
  const convRes = await pool.query(
    `SELECT c.*,
            f.name AS founder_name,
            f.role AS founder_role,
            f.contact_type AS founder_contact_type,
            f.identity_status AS founder_identity_status,
            s.name AS startup_name,
            s.domain AS startup_domain,
            s.hiring_status AS startup_hiring_status
     FROM conversations c
     JOIN founders f ON f.id = c.founder_id
     JOIN startups s ON s.id = c.startup_id
     WHERE c.user_id = $1
     ORDER BY c.last_activity_at DESC`,
    [userId]
  );

  const convIds = convRes.rows.map((c) => c.id);
  const messagesByConv = new Map();

  if (convIds.length > 0) {
    const msgRes = await pool.query(
      `SELECT * FROM messages
       WHERE conversation_id = ANY($1::uuid[])
       ORDER BY created_at ASC`,
      [convIds]
    );
    for (const m of msgRes.rows) {
      if (!messagesByConv.has(m.conversation_id)) {
        messagesByConv.set(m.conversation_id, []);
      }
      messagesByConv.get(m.conversation_id).push({
        id: m.id,
        conversationId: m.conversation_id,
        direction: m.direction,
        subject: m.subject,
        body: m.body,
        status: m.status,
        intendedRecipient: m.intended_recipient,
        actualRecipient: m.actual_recipient,
        messageId: m.message_id,
        inReplyTo: m.in_reply_to,
        evidenceUsed: m.evidence_used || {},
        sentAt: m.sent_at,
        receivedAt: m.received_at,
        createdAt: m.created_at,
        updatedAt: m.updated_at,
      });
    }
  }

  return convRes.rows.map((c) => ({
    id: c.id,
    userId: c.user_id,
    founderId: c.founder_id,
    founderName: c.founder_name,
    founderRole: c.founder_role,
    founderContactType: c.founder_contact_type,
    founderIdentityStatus: c.founder_identity_status,
    startupId: c.startup_id,
    startupName: c.startup_name,
    startupDomain: c.startup_domain,
    startupHiringStatus: c.startup_hiring_status,
    status: c.status,
    intendedEmail: c.intended_email,
    testMode: Boolean(c.test_mode),
    actualTestRecipient: c.actual_test_recipient,
    outreachAngle: c.outreach_angle,
    personalisationEvidence: c.personalisation_evidence || [],
    lastActivityAt: c.last_activity_at,
    messages: messagesByConv.get(c.id) || [],
  }));
}

export async function getDraftMessageContext(messageId, userId) {
  const res = await pool.query(
    `SELECT m.*, c.user_id, c.founder_id, c.startup_id,
            f.name AS founder_name, f.role AS founder_role,
            s.name AS startup_name, s.description AS startup_description,
            s.product AS startup_product, s.hiring_status AS startup_hiring_status
     FROM messages m
     JOIN conversations c ON c.id = m.conversation_id
     JOIN founders f ON f.id = c.founder_id
     JOIN startups s ON s.id = c.startup_id
     WHERE m.id = $1 AND c.user_id = $2
     LIMIT 1`,
    [messageId, userId]
  );
  return res.rows[0] || null;
}

export async function updateEmailDraft({ messageId, userId, subject, body, validationReport }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      `SELECT m.id, m.evidence_used, m.status
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = $1 AND c.user_id = $2
       LIMIT 1`,
      [messageId, userId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      await client.query('ROLLBACK');
      return null;
    }

    const mergedEvidence = {
      ...(typeof existing.evidence_used === 'object' && existing.evidence_used !== null
        ? existing.evidence_used
        : {}),
      validation: validationReport,
    };

    const updRes = await client.query(
      `UPDATE messages
       SET subject = $1,
           body = $2,
           evidence_used = $3::jsonb
       WHERE id = $4
       RETURNING *`,
      [subject, body, JSON.stringify(mergedEvidence), messageId]
    );

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'message', $2, 'email_draft_edited', $3::jsonb)`,
      [userId, messageId, JSON.stringify({ wordCount: validationReport?.word_count || 0 })]
    );

    await client.query('COMMIT');
    const row = updRes.rows[0];
    return {
      id: row.id,
      conversationId: row.conversation_id,
      direction: row.direction,
      subject: row.subject,
      body: row.body,
      status: row.status,
      intendedRecipient: row.intended_recipient,
      actualRecipient: row.actual_recipient,
      evidenceUsed: row.evidence_used || {},
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
