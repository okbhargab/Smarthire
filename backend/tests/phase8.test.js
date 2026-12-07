import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PIPELINE_STATUSES,
  updateConversationStatusSchema,
} from '../src/modules/emails/emails.schemas.js';
import {
  createMeetingSchema,
  updateMeetingSchema,
} from '../src/modules/meetings/meetings.schemas.js';
import { computeFunnelMetrics } from '../src/modules/dashboard/dashboard.routes.js';

test('Phase 8 Pipeline, Meetings, and Dashboard Funnel', async (t) => {
  await t.test('validates the 5 canonical Kanban pipeline stages', () => {
    assert.deepEqual(PIPELINE_STATUSES, [
      'draft',
      'contacted',
      'replied',
      'meeting_set',
      'completed',
    ]);
    for (const status of PIPELINE_STATUSES) {
      assert.equal(updateConversationStatusSchema.safeParse({ status }).success, true);
    }
    assert.equal(updateConversationStatusSchema.safeParse({ status: 'archived' }).success, false);
  });

  await t.test('validates createMeetingSchema and updateMeetingSchema', () => {
    const validCreate = createMeetingSchema.safeParse({
      conversationId: '550e8400-e29b-41d4-a716-446655440000',
      scheduledAt: '2026-12-08T10:30:00.000Z',
      notes: '15-min engineering intro call',
    });
    assert.equal(validCreate.success, true);

    assert.equal(
      createMeetingSchema.safeParse({
        conversationId: 'not-uuid',
        scheduledAt: 'not-a-date',
      }).success,
      false
    );

    assert.equal(updateMeetingSchema.safeParse({}).success, false);
    assert.equal(
      updateMeetingSchema.safeParse({ status: 'completed', notes: 'Great call' }).success,
      true
    );
  });

  await t.test('computeFunnelMetrics computes reply rate and pipeline totals accurately without fake defaults', () => {
    const zeroMetrics = computeFunnelMetrics({});
    assert.equal(zeroMetrics.pipeline.total, 0);
    assert.equal(zeroMetrics.messaging.replyRatePct, 0);
    assert.equal(zeroMetrics.meetings.total, 0);

    const activeMetrics = computeFunnelMetrics({
      conversationsByStatus: {
        draft: 2,
        contacted: 2,
        replied: 1,
        meeting_set: 1,
        completed: 0,
      },
      outboundSentCount: 4,
      outboundDraftCount: 2,
      inboundReplyCount: 2,
      meetingsByStatus: { scheduled: 1, completed: 1 },
    });

    assert.equal(activeMetrics.pipeline.total, 6);
    assert.equal(activeMetrics.pipeline.contactedOrFurther, 4);
    assert.equal(activeMetrics.pipeline.repliedOrFurther, 2);
    assert.equal(activeMetrics.messaging.replyRatePct, 50);
    assert.equal(activeMetrics.meetings.total, 2);
  });
});
