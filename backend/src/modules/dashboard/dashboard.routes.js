import { Router } from 'express';
import { pool } from '../../config/db.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/errors.js';

export function computeFunnelMetrics({
  conversationsByStatus = {},
  outboundSentCount = 0,
  outboundDraftCount = 0,
  inboundReplyCount = 0,
  meetingsByStatus = {},
}) {
  const stages = {
    draft: Number(conversationsByStatus.draft || 0),
    contacted: Number(conversationsByStatus.contacted || 0),
    replied: Number(conversationsByStatus.replied || 0),
    meeting_set: Number(conversationsByStatus.meeting_set || 0),
    completed: Number(conversationsByStatus.completed || 0),
  };
  const totalConversations = Object.values(stages).reduce((acc, n) => acc + n, 0);
  const contactedOrFurther = stages.contacted + stages.replied + stages.meeting_set + stages.completed;
  const repliedOrFurther = stages.replied + stages.meeting_set + stages.completed;

  const sent = Number(outboundSentCount || 0);
  const replies = Number(inboundReplyCount || 0);
  const replyRatePct =
    contactedOrFurther > 0 ? Math.round((repliedOrFurther / contactedOrFurther) * 100) : 0;

  return {
    pipeline: {
      ...stages,
      total: totalConversations,
      contactedOrFurther,
      repliedOrFurther,
    },
    messaging: {
      drafts: Number(outboundDraftCount || 0),
      sent,
      replies,
      replyRatePct,
    },
    meetings: {
      scheduled: Number(meetingsByStatus.scheduled || 0),
      rescheduled: Number(meetingsByStatus.rescheduled || 0),
      completed: Number(meetingsByStatus.completed || 0),
      cancelled: Number(meetingsByStatus.cancelled || 0),
      total:
        Number(meetingsByStatus.scheduled || 0) +
        Number(meetingsByStatus.rescheduled || 0) +
        Number(meetingsByStatus.completed || 0) +
        Number(meetingsByStatus.cancelled || 0),
    },
  };
}

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.user.id;

    const [
      profileRes,
      startupsRes,
      matchesRes,
      convStatusRes,
      msgStatsRes,
      meetingStatsRes,
      upcomingMeetingsRes,
      activityRes,
    ] = await Promise.all([
      pool.query(
        `SELECT cp.id, cp.profile_confirmed, cp.skills,
                (SELECT COUNT(*)::int FROM candidate_projects p WHERE p.profile_id = cp.id) AS project_count
         FROM candidate_profiles cp
         WHERE cp.user_id = $1
         LIMIT 1`,
        [userId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS active_count
         FROM startups
         WHERE verification_status IN ('verified', 'probable')`
      ),
      pool.query(
        `SELECT COUNT(*)::int AS match_count, COALESCE(MAX(m.score), 0) AS top_score
         FROM matches m
         JOIN candidate_profiles cp ON cp.id = m.profile_id
         WHERE cp.user_id = $1`,
        [userId]
      ),
      pool.query(
        `SELECT status, COUNT(*)::int AS cnt
         FROM conversations
         WHERE user_id = $1
         GROUP BY status`,
        [userId]
      ),
      pool.query(
        `SELECT m.direction, m.status, COUNT(*)::int AS cnt
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE c.user_id = $1
         GROUP BY m.direction, m.status`,
        [userId]
      ),
      pool.query(
        `SELECT status, COUNT(*)::int AS cnt
         FROM meetings
         WHERE user_id = $1
         GROUP BY status`,
        [userId]
      ),
      pool.query(
        `SELECT mt.id, mt.conversation_id, mt.scheduled_at, mt.status, mt.notes,
                f.name AS founder_name, f.role AS founder_role,
                s.name AS startup_name
         FROM meetings mt
         JOIN conversations c ON c.id = mt.conversation_id
         JOIN founders f ON f.id = c.founder_id
         JOIN startups s ON s.id = c.startup_id
         WHERE mt.user_id = $1
           AND mt.status IN ('scheduled', 'rescheduled')
         ORDER BY mt.scheduled_at ASC
         LIMIT 5`,
        [userId]
      ),
      pool.query(
        `SELECT id, entity_type, entity_id, action, metadata, created_at
         FROM activity_logs
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 12`,
        [userId]
      ),
    ]);

    const profileRow = profileRes.rows[0] || null;
    const conversationsByStatus = {};
    for (const r of convStatusRes.rows) {
      conversationsByStatus[r.status] = r.cnt;
    }

    let outboundSentCount = 0;
    let outboundDraftCount = 0;
    let inboundReplyCount = 0;
    for (const r of msgStatsRes.rows) {
      if (r.direction === 'outbound' && r.status === 'sent') outboundSentCount += r.cnt;
      if (r.direction === 'outbound' && r.status === 'draft') outboundDraftCount += r.cnt;
      if (r.direction === 'inbound' && r.status === 'received') inboundReplyCount += r.cnt;
    }

    const meetingsByStatus = {};
    for (const r of meetingStatsRes.rows) {
      meetingsByStatus[r.status] = r.cnt;
    }

    const funnel = computeFunnelMetrics({
      conversationsByStatus,
      outboundSentCount,
      outboundDraftCount,
      inboundReplyCount,
      meetingsByStatus,
    });

    res.json({
      profile: {
        exists: Boolean(profileRow),
        confirmed: Boolean(profileRow?.profile_confirmed),
        projectCount: profileRow?.project_count || 0,
        skillCount: Array.isArray(profileRow?.skills) ? profileRow.skills.length : 0,
      },
      startups: {
        activeCount: startupsRes.rows[0]?.active_count || 0,
        matchedCount: matchesRes.rows[0]?.match_count || 0,
        topMatchScore: Number(matchesRes.rows[0]?.top_score || 0),
      },
      ...funnel,
      upcomingMeetings: upcomingMeetingsRes.rows.map((m) => ({
        id: m.id,
        conversationId: m.conversation_id,
        scheduledAt: m.scheduled_at,
        status: m.status,
        notes: m.notes || '',
        founderName: m.founder_name,
        founderRole: m.founder_role,
        startupName: m.startup_name,
      })),
      recentActivity: activityRes.rows.map((a) => ({
        id: a.id,
        entityType: a.entity_type,
        entityId: a.entity_id,
        action: a.action,
        metadata: a.metadata || {},
        createdAt: a.created_at,
      })),
    });
  })
);

export default router;
