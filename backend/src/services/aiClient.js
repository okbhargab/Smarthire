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