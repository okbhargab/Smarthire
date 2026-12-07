import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertImapConfigured,
  extractMessageIds,
  fetchInboxMessages,
  matchReplyToOutboundIds,
  parseRawEmail,
} from '../src/integrations/imap/imapClient.js';

test('Phase 7 IMAP reply parsing and thread matching', async (t) => {
  await t.test('assertImapConfigured rejects missing credentials loudly', () => {
    assert.throws(
      () =>
        assertImapConfigured({
          imap: { host: 'imap.gmail.com', port: 993, user: '', pass: '' },
        }),
      (err) => err.code === 'IMAP_NOT_CONFIGURED' && err.statusCode === 400
    );
  });

  await t.test('extractMessageIds normalizes multi-ID References headers', () => {
    const ids = extractMessageIds(
      ' <First-Id@proofr.local>\r\n <Second-Id@mail.gmail.com> <first-id@proofr.local>'
    );
    assert.deepEqual(ids, ['<first-id@proofr.local>', '<second-id@mail.gmail.com>']);
  });

  await t.test('parseRawEmail decodes multipart quoted-printable Gmail reply and ignores our own outbound banner copy', () => {
    const rawReply = [
      'Message-ID: <CAReply123@mail.gmail.com>',
      'In-Reply-To: <11111111-2222-3333-4444-555555555555@proofr.local>',
      'References: <0000@other.local>',
      ' <11111111-2222-3333-4444-555555555555@proofr.local>',
      'From: Harshil Mathur <bhargabdaspersonal@gmail.com>',
      'Subject: Re: PhoenixGuard x Razorpay',
      'Date: Mon, 7 Dec 2026 11:00:00 +0530',
      'Content-Type: multipart/alternative; boundary="boundary-123"',
      '',
      '--boundary-123',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'Looks very relevant =E2=80=94 let=27s chat tomorrow at 4 PM IST.',
      '--boundary-123',
      'Content-Type: text/html; charset="UTF-8"',
      '',
      '<div>Looks very relevant</div>',
      '--boundary-123--',
    ].join('\r\n');

    const parsed = parseRawEmail(rawReply);
    assert.equal(parsed.messageId, '<careply123@mail.gmail.com>');
    assert.equal(
      parsed.inReplyTo,
      '<11111111-2222-3333-4444-555555555555@proofr.local>'
    );
    assert.deepEqual(parsed.references, [
      '<0000@other.local>',
      '<11111111-2222-3333-4444-555555555555@proofr.local>',
    ]);
    assert.equal(parsed.subject, 'Re: PhoenixGuard x Razorpay');
    assert.match(parsed.body, /Looks very relevant — let's chat tomorrow at 4 PM IST\./);

    const outboundSet = new Set(['<11111111-2222-3333-4444-555555555555@proofr.local>']);
    assert.deepEqual(matchReplyToOutboundIds(parsed, outboundSet), {
      matchedOutboundMessageId: '<11111111-2222-3333-4444-555555555555@proofr.local>',
      matchSource: 'in_reply_to',
    });

    const selfOutboundCopy = parseRawEmail(
      [
        'Message-ID: <11111111-2222-3333-4444-555555555555@proofr.local>',
        'X-Proofr-Test-Mode: true',
        'Subject: PhoenixGuard x Razorpay',
        '',
        'Original outbound copy',
      ].join('\r\n')
    );
    assert.equal(matchReplyToOutboundIds(selfOutboundCopy, outboundSet), null);
  });

  await t.test('fetchInboxMessages reads messages via injected ImapFlow client cleanly', async () => {
    let released = false;
    let loggedOut = false;

    const fakeImapFactory = () => ({
      async connect() {},
      async getMailboxLock() {
        return {
          release() {
            released = true;
          },
        };
      },
      async search() {
        return [101];
      },
      async *fetch() {
        yield {
          uid: 101,
          envelope: { messageId: '<CA-Reply@mail.gmail.com>', subject: 'Re: Hi' },
          source: Buffer.from(
            [
              'Message-ID: <CA-Reply@mail.gmail.com>',
              'References: <out-1@proofr.local>',
              'From: Test Inbox <me@gmail.com>',
              'Subject: Re: Hi',
              '',
              'Sounds good!',
            ].join('\r\n')
          ),
        };
      },
      async logout() {
        loggedOut = true;
      },
    });

    const messages = await fetchInboxMessages(
      { sinceDays: 3, limit: 20 },
      {
        configEnv: {
          imap: { host: 'imap.gmail.com', port: 993, user: 'me@gmail.com', pass: 'secret' },
        },
        imapFactory: fakeImapFactory,
      }
    );

    assert.equal(released, true);
    assert.equal(loggedOut, true);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].messageId, '<ca-reply@mail.gmail.com>');
    assert.deepEqual(messages[0].references, ['<out-1@proofr.local>']);
    assert.equal(messages[0].body, 'Sounds good!');
  });
});
