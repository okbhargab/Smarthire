import { pool } from '../../config/db.js';

function serializeMeetingRow(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userId: row.user_id,
    scheduledAt: row.scheduled_at,
    status: row.status,
    notes: row.notes || '',
    founderId: row.founder_id || null,
    founderName: row.founder_name || null,
    founderRole: row.founder_role || null,
    startupId: row.startup_id || null,
    startupName: row.startup_name || null,
    intendedEmail: row.intended_email || null,
    conversationStatus: row.conversation_status || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMeetingsForUser(userId) {
  const res = await pool.query(
    `SELECT mt.*,
            c.founder_id, c.startup_id, c.intended_email, c.status AS conversation_status,
            f.name AS founder_name, f.role AS founder_role,
            s.name AS startup_name
     FROM meetings mt
     JOIN conversations c ON c.id = mt.conversation_id
     JOIN founders f ON f.id = c.founder_id
     JOIN startups s ON s.id = c.startup_id
     WHERE mt.user_id = $1
     ORDER BY mt.scheduled_at ASC, mt.created_at DESC`,
    [userId]
  );
  return res.rows.map(serializeMeetingRow);
}

export async function createMeetingForUser({ userId, conversationId, scheduledAt, notes = '' }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const convRes = await client.query(
      `SELECT id, founder_id, startup_id, intended_email, status
       FROM conversations
       WHERE id = $1 AND user_id = $2
       LIMIT 1`,
      [conversationId, userId]
    );
    const conv = convRes.rows[0];
    if (!conv) {
      await client.query('ROLLBACK');
      return null;
    }

    const insertRes = await client.query(
      `INSERT INTO meetings (conversation_id, user_id, scheduled_at, status, notes)
       VALUES ($1, $2, $3::timestamptz, 'scheduled', $4)
       RETURNING *`,
      [conversationId, userId, new Date(scheduledAt).toISOString(), notes]
    );
    const created = insertRes.rows[0];

    const updatedConvRes = await client.query(
      `UPDATE conversations
       SET status = CASE WHEN status = 'completed' THEN status ELSE 'meeting_set' END,
           last_activity_at = NOW()
       WHERE id = $1
       RETURNING status`,
      [conversationId]
    );

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'meeting', $2, 'meeting_scheduled', $3::jsonb)`,
      [
        userId,
        created.id,
        JSON.stringify({
          conversationId,
          scheduledAt: created.scheduled_at,
          conversationStatus: updatedConvRes.rows[0]?.status || 'meeting_set',
        }),
      ]
    );

    await client.query('COMMIT');

    const enrichedRes = await pool.query(
      `SELECT mt.*,
              c.founder_id, c.startup_id, c.intended_email, c.status AS conversation_status,
              f.name AS founder_name, f.role AS founder_role,
              s.name AS startup_name
       FROM meetings mt
       JOIN conversations c ON c.id = mt.conversation_id
       JOIN founders f ON f.id = c.founder_id
       JOIN startups s ON s.id = c.startup_id
       WHERE mt.id = $1
       LIMIT 1`,
      [created.id]
    );
    return serializeMeetingRow(enrichedRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateMeetingForUser({ meetingId, userId, scheduledAt, status, notes }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      `SELECT * FROM meetings WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [meetingId, userId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      await client.query('ROLLBACK');
      return null;
    }

    const nextScheduledAt =
      scheduledAt !== undefined ? new Date(scheduledAt).toISOString() : existing.scheduled_at;
    const nextStatus = status !== undefined ? status : existing.status;
    const nextNotes = notes !== undefined ? notes : existing.notes;

    const updRes = await client.query(
      `UPDATE meetings
       SET scheduled_at = $1::timestamptz,
           status = $2,
           notes = $3
       WHERE id = $4
       RETURNING *`,
      [nextScheduledAt, nextStatus, nextNotes, meetingId]
    );

    if (nextStatus === 'completed') {
      await client.query(
        `UPDATE conversations
         SET status = 'completed',
             last_activity_at = NOW()
         WHERE id = $1`,
        [existing.conversation_id]
      );
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, entity_type, entity_id, action, metadata)
       VALUES ($1, 'meeting', $2, 'meeting_updated', $3::jsonb)`,
      [
        userId,
        meetingId,
        JSON.stringify({
          conversationId: existing.conversation_id,
          status: nextStatus,
          scheduledAt: nextScheduledAt,
        }),
      ]
    );

    await client.query('COMMIT');

    const enrichedRes = await pool.query(
      `SELECT mt.*,
              c.founder_id, c.startup_id, c.intended_email, c.status AS conversation_status,
              f.name AS founder_name, f.role AS founder_role,
              s.name AS startup_name
       FROM meetings mt
       JOIN conversations c ON c.id = mt.conversation_id
       JOIN founders f ON f.id = c.founder_id
       JOIN startups s ON s.id = c.startup_id
       WHERE mt.id = $1
       LIMIT 1`,
      [updRes.rows[0].id]
    );
    return serializeMeetingRow(enrichedRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
