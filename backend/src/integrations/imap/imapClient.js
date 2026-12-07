import { ImapFlow } from 'imapflow';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { normalizeMessageId } from '../smtp/smtpClient.js';

export function assertImapConfigured(configEnv = env) {
  const imap = configEnv.imap || {};
  if (!imap.host || !imap.port || !imap.user || !imap.pass) {
    throw new AppError(
      400,
      'IMAP_NOT_CONFIGURED',
      'IMAP_USER and IMAP_PASS must be configured in .env before syncing replies.'
    );
  }
  return imap;
}

export function extractMessageIds(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') {
    return [];
  }
  const bracketMatches = headerValue.match(/<[^>\s]+>/g);
  const tokens = bracketMatches && bracketMatches.length > 0
    ? bracketMatches
    : headerValue.trim().split(/\s+/);

  const seen = new Set();
  const result = [];
  for (const token of tokens) {
    const normalized = normalizeMessageId(token);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

function parseHeadersBlock(rawHeaderBlock) {
  const unfolded = rawHeaderBlock.replace(/\r?\n[ \t]+/g, ' ');
  const headers = new Map();
  for (const line of unfolded.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) {
      continue;
    }
    const name = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();
    if (headers.has(name)) {
      headers.set(name, `${headers.get(name)} ${value}`);
    } else {
      headers.set(name, value);
    }
  }
  return headers;
}

function decodeQuotedPrintable(input) {
  const normalized = input.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < normalized.length; i += 1) {
    if (
      normalized[i] === '=' &&
      i + 2 < normalized.length &&
      /^[0-9a-fA-F]{2}$/.test(normalized.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(normalized.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = normalized.charCodeAt(i);
      if (code < 128) {
        bytes.push(code);
      } else {
        for (const b of Buffer.from(normalized[i], 'utf8')) {
          bytes.push(b);
        }
      }
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function decodeBodyTransfer(body, encodingHeader = '') {
  const encoding = encodingHeader.trim().toLowerCase();
  if (encoding === 'base64') {
    const cleaned = body.replace(/\s+/g, '');
    return Buffer.from(cleaned, 'base64').toString('utf8');
  }
  if (encoding === 'quoted-printable') {
    return decodeQuotedPrintable(body);
  }
  return body;
}

function stripHtmlTags(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitHeaderAndBody(raw) {
  const crlfIdx = raw.indexOf('\r\n\r\n');
  const lfIdx = raw.indexOf('\n\n');
  if (crlfIdx !== -1 && (lfIdx === -1 || crlfIdx <= lfIdx)) {
    return {
      headerText: raw.slice(0, crlfIdx),
      bodyText: raw.slice(crlfIdx + 4),
    };
  }
  if (lfIdx !== -1) {
    return {
      headerText: raw.slice(0, lfIdx),
      bodyText: raw.slice(lfIdx + 2),
    };
  }
  return { headerText: raw, bodyText: '' };
}

function extractTextFromMimeEntity(rawEntity) {
  const { headerText, bodyText } = splitHeaderAndBody(rawEntity);
  const headers = parseHeadersBlock(headerText);
  const contentType = headers.get('content-type') || 'text/plain';
  const transferEncoding = headers.get('content-transfer-encoding') || '';

  const boundaryMatch = contentType.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
  if (boundaryMatch) {
    const boundary = boundaryMatch[1] || boundaryMatch[2];
    const escapedBoundary = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = bodyText.split(new RegExp(`--${escapedBoundary}(?:--)?\\r?\\n?`));

    let htmlFallback = '';
    for (const part of parts) {
      const trimmedPart = part.trim();
      if (!trimmedPart || trimmedPart === '--') {
        continue;
      }
      const extracted = extractTextFromMimeEntity(trimmedPart);
      if (extracted.plainText) {
        return extracted;
      }
      if (!htmlFallback && extracted.htmlText) {
        htmlFallback = extracted.htmlText;
      }
    }
    return { plainText: '', htmlText: htmlFallback };
  }

  const decoded = decodeBodyTransfer(bodyText, transferEncoding).replace(/\r\n/g, '\n').trim();
  if (/text\/html/i.test(contentType)) {
    return { plainText: '', htmlText: stripHtmlTags(decoded) };
  }
  if (/text\/plain/i.test(contentType) || !contentType) {
    return { plainText: decoded, htmlText: '' };
  }
  return { plainText: '', htmlText: '' };
}

export function parseRawEmail(rawSource, envelope = {}) {
  const rawText = Buffer.isBuffer(rawSource) ? rawSource.toString('utf8') : String(rawSource || '');
  const { headerText } = splitHeaderAndBody(rawText);
  const headers = parseHeadersBlock(headerText);

  const messageId =
    normalizeMessageId(headers.get('message-id')) || normalizeMessageId(envelope.messageId);
  const inReplyToIds = extractMessageIds(
    headers.get('in-reply-to') || (typeof envelope.inReplyTo === 'string' ? envelope.inReplyTo : '')
  );
  const inReplyTo = inReplyToIds[0] || null;
  const references = extractMessageIds(headers.get('references') || '');

  const envelopeFrom = Array.isArray(envelope.from) && envelope.from[0]
    ? envelope.from[0].address || envelope.from[0].name || ''
    : '';
  const from = (headers.get('from') || envelopeFrom || '').trim();
  const subject = (headers.get('subject') || envelope.subject || '').trim();
  const rawDate = headers.get('date') || envelope.date || null;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const receivedAt = parsedDate && !Number.isNaN(parsedDate.getTime())
    ? parsedDate.toISOString()
    : new Date().toISOString();

  const { plainText, htmlText } = extractTextFromMimeEntity(rawText);
  const body = (plainText || htmlText || '').trim();

  return {
    messageId,
    inReplyTo,
    references,
    referencesHeader: headers.get('references') || null,
    from,
    subject,
    body,
    receivedAt,
    isProofrOutboundBanner: (headers.get('x-proofr-test-mode') || '').toLowerCase() === 'true',
  };
}

export function matchReplyToOutboundIds(parsedMessage, outboundMessageIdsSet) {
  if (!parsedMessage || !outboundMessageIdsSet || outboundMessageIdsSet.size === 0) {
    return null;
  }

  // Never match our own stored outbound message record or raw test-sender banner copy.
  if (parsedMessage.isProofrOutboundBanner) {
    return null;
  }
  if (parsedMessage.messageId && outboundMessageIdsSet.has(parsedMessage.messageId)) {
    return null;
  }

  if (parsedMessage.inReplyTo && outboundMessageIdsSet.has(parsedMessage.inReplyTo)) {
    return {
      matchedOutboundMessageId: parsedMessage.inReplyTo,
      matchSource: 'in_reply_to',
    };
  }

  for (let i = parsedMessage.references.length - 1; i >= 0; i -= 1) {
    const refId = parsedMessage.references[i];
    if (outboundMessageIdsSet.has(refId)) {
      return {
        matchedOutboundMessageId: refId,
        matchSource: 'references',
      };
    }
  }

  return null;
}

export async function fetchInboxMessages(
  { sinceDays = 7, limit = 100 } = {},
  { configEnv = env, imapFactory = (opts) => new ImapFlow(opts) } = {}
) {
  const imap = assertImapConfigured(configEnv);

  const client = imapFactory({
    host: imap.host,
    port: imap.port,
    secure: imap.port === 993,
    auth: {
      user: imap.user,
      pass: imap.pass,
    },
    logger: false,
  });

  const sinceDate = new Date(Date.now() - Math.max(1, sinceDays) * 24 * 60 * 60 * 1000);
  const parsedMessages = [];

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = await client.search({ since: sinceDate }, { uid: true });
      if (Array.isArray(uids) && uids.length > 0) {
        const targetUids = uids.slice(-Math.max(1, limit));
        for await (const msg of client.fetch(
          targetUids,
          { uid: true, envelope: true, source: true },
          { uid: true }
        )) {
          const parsed = parseRawEmail(msg.source, msg.envelope || {});
          if (parsed.messageId) {
            parsedMessages.push({ uid: msg.uid, ...parsed });
          }
        }
      }
    } finally {
      lock.release();
    }
    return parsedMessages;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      503,
      'IMAP_SYNC_FAILED',
      `Failed to sync IMAP inbox: ${err?.message || 'Unknown IMAP error'}`,
      { code: err?.code || null }
    );
  } finally {
    try {
      await client.logout();
    } catch {
      // Connection already closed or failed before auth; ignore cleanup error.
    }
  }
}
