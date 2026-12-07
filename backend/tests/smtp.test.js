import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSmtpConfigured,
  buildTestEmailPayload,
  isValidTestEmail,
  normalizeMessageId,
  resolveTestRecipient,
  sendTestEmail,
} from '../src/integrations/smtp/smtpClient.js';

test('Phase 7 SMTP test safety checks', async (t) => {
  await t.test('rejects placeholder and empty TEST_EMAIL addresses', () => {
    assert.equal(isValidTestEmail(''), false);
    assert.equal(isValidTestEmail('your_own_email@example.com'), false);
    assert.equal(isValidTestEmail('bhargabdaspersonal@example.com'), false);
    assert.equal(isValidTestEmail('not-an-email'), false);
    assert.equal(isValidTestEmail('bhargabdaspersonal@gmail.com'), true);
  });

  await t.test('resolveTestRecipient blocks sending when TEST_EMAIL is placeholder or TEST_MODE is false', () => {
    assert.throws(
      () => resolveTestRecipient({ testMode: true, testEmail: 'bhargabdaspersonal@example.com' }),
      (err) => err.code === 'TEST_EMAIL_NOT_CONFIGURED' && err.statusCode === 400
    );

    assert.throws(
      () => resolveTestRecipient({ testMode: false, testEmail: 'bhargabdaspersonal@gmail.com' }),
      (err) => err.code === 'TEST_MODE_VIOLATION' && err.statusCode === 500
    );
  });

  await t.test('assertSmtpConfigured fails cleanly without fabricating success', () => {
    assert.throws(
      () =>
        assertSmtpConfigured({
          smtp: { host: 'smtp.gmail.com', port: 587, user: '', pass: '' },
        }),
      (err) => err.code === 'SMTP_NOT_CONFIGURED' && err.statusCode === 400
    );
  });

  await t.test('sendTestEmail routes exclusively to TEST_EMAIL even when intendedRecipient is a real founder', async () => {
    const captured = [];
    const fakeTransportFactory = () => ({
      async sendMail(options) {
        captured.push(options);
        return {
          messageId: options.messageId,
          accepted: [options.to],
          response: '250 2.0.0 OK',
        };
      },
    });

    const result = await sendTestEmail(
      {
        subject: 'PhoenixGuard x Razorpay reliability',
        body: 'Hi Harshil,\n\nI built PhoenixGuard for digital arrest scam detection.',
        intendedRecipient: 'harshil@razorpay.com',
        fromName: 'Bhargab Das',
      },
      {
        configEnv: {
          testMode: true,
          testEmail: 'bhargabdaspersonal@gmail.com',
          smtp: {
            host: 'smtp.gmail.com',
            port: 587,
            secure: false,
            user: 'sender@gmail.com',
            pass: 'app-password',
          },
        },
        transportFactory: fakeTransportFactory,
      }
    );

    assert.equal(captured.length, 1);
    assert.equal(captured[0].to, 'bhargabdaspersonal@gmail.com');
    assert.notEqual(captured[0].to, 'harshil@razorpay.com');
    assert.equal(captured[0].headers['X-Proofr-Intended-Recipient'], 'harshil@razorpay.com');
    assert.match(captured[0].text, /Intended founder recipient: harshil@razorpay\.com/);
    assert.match(result.messageId, /^<.+@proofr\.local>$/);
    assert.equal(result.actualRecipient, 'bhargabdaspersonal@gmail.com');
    assert.equal(result.intendedRecipient, 'harshil@razorpay.com');
    assert.equal(result.testMode, true);
  });

  await t.test('normalizeMessageId canonicalizes angle brackets and case', () => {
    assert.equal(normalizeMessageId('  <AbC-123@Proofr.Local> '), '<abc-123@proofr.local>');
    assert.equal(normalizeMessageId('AbC-123@proofr.local'), '<abc-123@proofr.local>');
    assert.equal(normalizeMessageId(''), null);

    const payload = buildTestEmailPayload({
      subject: 'Hello',
      body: 'Body text',
      intendedRecipient: 'founder@startup.in',
      testRecipient: 'me@gmail.com',
      fromEmail: 'me@gmail.com',
      inReplyTo: 'Parent-Id@proofr.local',
    });
    assert.equal(payload.inReplyTo, '<parent-id@proofr.local>');
    assert.equal(payload.references, '<parent-id@proofr.local>');
  });
});
