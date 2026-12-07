import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';

const PLACEHOLDER_DOMAINS = new Set(['example.com', 'example.org', 'example.net']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeMessageId(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const unwrapped = trimmed.replace(/^<+/, '').replace(/>+$/, '').trim();
  if (!unwrapped) {
    return null;
  }
  return `<${unwrapped.toLowerCase()}>`;
}

export function isValidTestEmail(email) {
  if (!email || typeof email !== 'string') {
    return false;
  }
  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(trimmed)) {
    return false;
  }
  if (trimmed === 'your_own_email@example.com') {
    return false;
  }
  const domain = trimmed.split('@')[1];
  return Boolean(domain && !PLACEHOLDER_DOMAINS.has(domain));
}

export function resolveTestRecipient(configEnv = env) {
  if (configEnv.testMode !== true) {
    throw new AppError(
      500,
      'TEST_MODE_VIOLATION',
      'TEST_MODE must always remain enabled for outbound emails.'
    );
  }

  const candidate = (configEnv.testEmail || '').trim();
  if (!isValidTestEmail(candidate)) {
    throw new AppError(
      400,
      'TEST_EMAIL_NOT_CONFIGURED',
      'Configure a real TEST_EMAIL address in .env (not empty or @example.com) before sending test emails.'
    );
  }

  return candidate;
}

export function assertSmtpConfigured(configEnv = env) {
  const smtp = configEnv.smtp || {};
  if (!smtp.host || !smtp.port || !smtp.user || !smtp.pass) {
    throw new AppError(
      400,
      'SMTP_NOT_CONFIGURED',
      'SMTP_USER and SMTP_PASS must be configured in .env before sending test emails.'
    );
  }
  return smtp;
}

export function buildTestEmailPayload({
  subject,
  body,
  intendedRecipient,
  testRecipient,
  fromEmail,
  fromName,
  messageId,
  inReplyTo,
  referencesHeader,
}) {
  if (!subject || !subject.trim() || !body || !body.trim()) {
    throw new AppError(400, 'EMAIL_CONTENT_REQUIRED', 'Subject and body are required to send an email.');
  }

  const resolvedMessageId =
    normalizeMessageId(messageId) || normalizeMessageId(`<${crypto.randomUUID()}@proofr.local>`);

  const bannerLines = [
    '[PROOFR TEST MODE — SAFE REDIRECT]',
    `Intended founder recipient: ${intendedRecipient || 'unspecified'}`,
    `Actual test inbox recipient: ${testRecipient}`,
    '------------------------------------------------------------',
    '',
  ];

  const payload = {
    from: fromName ? `"${fromName.replace(/"/g, '')}" <${fromEmail}>` : fromEmail,
    // Backend-enforced safety invariant: SMTP "to" MUST ONLY be TEST_EMAIL.
    to: testRecipient,
    subject: subject.trim(),
    text: `${bannerLines.join('\n')}${body.trim()}\n`,
    messageId: resolvedMessageId,
    headers: {
      'X-Proofr-Test-Mode': 'true',
      'X-Proofr-Intended-Recipient': intendedRecipient || '',
    },
  };

  const normalizedReplyTo = normalizeMessageId(inReplyTo);
  if (normalizedReplyTo) {
    payload.inReplyTo = normalizedReplyTo;
  }
  if (referencesHeader && typeof referencesHeader === 'string' && referencesHeader.trim()) {
    payload.references = referencesHeader.trim();
  } else if (normalizedReplyTo) {
    payload.references = normalizedReplyTo;
  }

  return payload;
}

export async function sendTestEmail(
  {
    subject,
    body,
    intendedRecipient,
    fromName = 'Proofr Candidate',
    messageId,
    inReplyTo,
    referencesHeader,
  },
  { configEnv = env, transportFactory = nodemailer.createTransport } = {}
) {
  const actualRecipient = resolveTestRecipient(configEnv);
  const smtp = assertSmtpConfigured(configEnv);

  const mailOptions = buildTestEmailPayload({
    subject,
    body,
    intendedRecipient,
    testRecipient: actualRecipient,
    fromEmail: smtp.user,
    fromName,
    messageId,
    inReplyTo,
    referencesHeader,
  });

  const transporter = transportFactory({
    host: smtp.host,
    port: smtp.port,
    secure: Boolean(smtp.secure),
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  try {
    const info = await transporter.sendMail(mailOptions);
    const providerMessageId = normalizeMessageId(info?.messageId) || mailOptions.messageId;
    return {
      messageId: providerMessageId,
      actualRecipient,
      intendedRecipient: intendedRecipient || null,
      accepted: Array.isArray(info?.accepted) ? info.accepted : [actualRecipient],
      response: info?.response || '250 OK',
      testMode: true,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      503,
      'SMTP_SEND_FAILED',
      `SMTP delivery failed: ${err?.message || 'Unknown SMTP error'}`,
      { code: err?.code || null, responseCode: err?.responseCode || null }
    );
  }
}
