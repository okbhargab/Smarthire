import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conversationIdParamSchema,
  syncRepliesBodySchema,
} from '../src/modules/emails/emails.schemas.js';
import { syncRepliesWithImap } from '../src/modules/emails/emails.repository.js';

test('Phase 7 Outreach schemas and reply sync orchestration', async (t) => {
  await t.test('validates conversation UUID and syncReplies bounds', () => {
    assert.equal(
      conversationIdParamSchema.safeParse('550e8400-e29b-41d4-a716-446655440000').success,
      true
    );
    assert.equal(conversationIdParamSchema.safeParse('not-a-uuid').success, false);

    assert.equal(syncRepliesBodySchema.parse({}).sinceDays, 7);
    assert.equal(syncRepliesBodySchema.parse({ sinceDays: 14 }).sinceDays, 14);
    assert.equal(syncRepliesBodySchema.safeParse({ sinceDays: 90 }).success, false);
  });

  await t.test('syncRepliesWithImap matches replies by In-Reply-To/References and handles duplicates idempotently', async () => {
    const recorded = [];
    const seenIds = new Set();

    const result = await syncRepliesWithImap(
      { userId: 'user-1', sinceDays: 7 },
      {
        configEnv: {
          testEmail: 'me@gmail.com',
          imap: { host: 'imap.gmail.com', port: 993, user: 'me@gmail.com', pass: 'secret' },
        },
        listOutboundFn: async () => [
          {
            id: 'msg-row-1',
            conversation_id: 'conv-1',
            user_id: 'user-1',
            message_id: '<out-111@proofr.local>',
          },
        ],
        fetchMessagesFn: async () => [
          {
            uid: 1,
            messageId: '<out-111@proofr.local>',
            inReplyTo: null,
            references: [],
            isProofrOutboundBanner: true,
            subject: 'Cold Outreach',
            body: 'Outbound copy',
          },
          {
            uid: 2,
            messageId: '<reply-new@mail.gmail.com>',
            inReplyTo: '<out-111@proofr.local>',
            references: ['<out-111@proofr.local>'],
            isProofrOutboundBanner: false,
            from: 'Founder <me@gmail.com>',
            subject: 'Re: Cold Outreach',
            body: 'Happy to connect this week.',
            receivedAt: '2026-12-07T05:00:00.000Z',
          },
          {
            uid: 3,
            messageId: '<reply-dup@mail.gmail.com>',
            inReplyTo: null,
            references: ['<out-111@proofr.local>'],
            isProofrOutboundBanner: false,
            from: 'Founder <me@gmail.com>',
            subject: 'Re: Cold Outreach',
            body: 'Already recorded earlier',
            receivedAt: '2026-12-07T05:05:00.000Z',
          },
          {
            uid: 4,
            messageId: '<unrelated@mail.gmail.com>',
            inReplyTo: '<someone-else@gmail.com>',
            references: [],
            isProofrOutboundBanner: false,
            from: 'Newsletter <news@site.com>',
            subject: 'Weekly digest',
            body: 'Unrelated mail',
          },
        ],
        recordReplyFn: async ({ conversationId, inboundMessage, matchedOutboundMessageId }) => {
          if (inboundMessage.messageId === '<reply-dup@mail.gmail.com>' || seenIds.has(inboundMessage.messageId)) {
            return null;
          }
          seenIds.add(inboundMessage.messageId);
          const item = {
            id: 'inbound-row-1',
            conversationId,
            messageId: inboundMessage.messageId,
            matchedOutboundMessageId,
          };
          recorded.push(item);
          return item;
        },
      }
    );

    assert.equal(result.checkedMessages, 4);
    assert.equal(result.trackedOutboundCount, 1);
    assert.equal(result.matchedReplies, 2);
    assert.equal(result.insertedReplies, 1);
    assert.equal(result.skippedDuplicates, 1);
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0].conversationId, 'conv-1');
    assert.equal(recorded[0].matchedOutboundMessageId, '<out-111@proofr.local>');
  });
});
