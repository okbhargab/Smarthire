import axios from 'axios';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export const aiHttp = axios.create({
  baseURL: env.aiServiceUrl,
  timeout: 15000,
});

export async function checkAiServiceHealth() {
  const { data } = await aiHttp.get('/health', { timeout: 3000 });
  return data;
}

async function postAiJson(path, payload, timeoutMs = 120000, defaultCode = 'AI_REQUEST_FAILED') {
  let response;
  try {
    response = await fetch(`${env.aiServiceUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new AppError(
      503,
      'AI_SERVICE_UNAVAILABLE',
      `Failed to reach AI service: ${err.message}`
    );
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    const code = detail?.error_code || defaultCode;
    const message =
      detail?.message ||
      (typeof detail === 'string' ? detail : `AI service returned HTTP ${response.status}`);
    throw new AppError(response.status, code, message);
  }

  return body;
}

/**
 * Forwards an uploaded PDF buffer to FastAPI /api/v1/resume/parse and propagates structured errors.
 */
export async function parseResumeWithAiService({ buffer, originalname }) {
  const form = new FormData();
  const blob = new Blob([buffer], { type: 'application/pdf' });
  form.append('file', blob, originalname || 'resume.pdf');

  let response;
  try {
    response = await fetch(`${env.aiServiceUrl}/api/v1/resume/parse`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(120000),
    });
  } catch (err) {
    throw new AppError(
      503,
      'AI_SERVICE_UNAVAILABLE',
      `Failed to reach AI service: ${err.message}`
    );
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    const code = detail?.error_code || 'RESUME_PARSE_FAILED';
    const message =
      detail?.message ||
      (typeof detail === 'string' ? detail : `AI service returned HTTP ${response.status}`);
    throw new AppError(response.status, code, message);
  }

  return body;
}

export async function extractStartupWithAiService(payload) {
  return postAiJson('/api/v1/startups/extract', payload, 120000, 'STARTUP_EXTRACT_FAILED');
}

export async function discoverYcStartupsWithAiService({ limit = 15, use_llm = true }) {
  return postAiJson(
    '/api/v1/startups/discover-yc',
    { limit, use_llm },
    300000,
    'YC_DISCOVERY_FAILED'
  );
}

export async function fetchYcCandidatesWithAiService({ limit = 15 }) {
  return postAiJson('/api/v1/startups/yc-candidates', { limit, use_llm: false }, 30000, 'YC_FEED_UNAVAILABLE');
}

export async function extractFoundersWithAiService(payload) {
  return postAiJson('/api/v1/founders/extract', payload, 180000, 'FOUNDER_EXTRACT_FAILED');
}

export async function generateDossierWithAiService(payload) {
  return postAiJson('/api/v1/founders/dossier', payload, 120000, 'DOSSIER_GENERATE_FAILED');
}

export async function embedTextsWithAiService(texts) {
  return postAiJson('/api/v1/embeddings/embed', { texts }, 60000, 'EMBEDDING_FAILED');
}

export async function scoreMatchesWithAiService(payload) {
  return postAiJson('/api/v1/matching/score', payload, 120000, 'MATCH_SCORE_FAILED');
}

export async function explainMatchWithAiService(payload) {
  return postAiJson('/api/v1/matching/explain', payload, 120000, 'MATCH_EXPLAIN_FAILED');
}

export async function generateEmailWithAiService(payload) {
  return postAiJson('/api/v1/email/generate', payload, 120000, 'EMAIL_GENERATE_FAILED');
}

export async function validateEmailWithAiService(payload) {
  return postAiJson('/api/v1/email/validate', payload, 30000, 'EMAIL_VALIDATE_FAILED');
}