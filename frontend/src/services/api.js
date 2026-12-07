import axios from 'axios';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const BACKEND_ROOT = API_BASE.replace(/\/api$/, '');
const TOKEN_STORAGE_KEY = 'proofr_auth_token';

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export async function fetchSystemHealth() {
  const { data } = await axios.get(`${BACKEND_ROOT}/health`, { timeout: 5000 });
  return data;
}

export async function registerUser(payload) {
  const { data } = await api.post('/auth/register', payload);
  return data;
}

export async function loginUser(payload) {
  const { data } = await api.post('/auth/login', payload);
  return data;
}

export async function fetchCurrentUser() {
  const { data } = await api.get('/auth/me');
  return data;
}

export async function fetchProfile() {
  const { data } = await api.get('/profile');
  return data;
}

export async function updateProfile(payload) {
  const { data } = await api.patch('/profile', payload);
  return data;
}

export async function uploadResumePdf(file) {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post('/profile/resume', formData, {
    timeout: 120000,
  });
  return data;
}

export async function fetchStartups(params = {}) {
  const { data } = await api.get('/startups', { params });
  return data;
}

export async function fetchStartupDetail(id) {
  const { data } = await api.get(`/startups/${id}`);
  return data;
}

export async function fetchYcCandidates(limit = 15) {
  const { data } = await api.post('/startups/yc-candidates', { limit });
  return data;
}

export async function ingestManualStartup(payload) {
  const { data } = await api.post('/startups/ingest/manual', payload, {
    timeout: 120000,
  });
  return data;
}

export async function updateStartupVerificationStatus(id, verificationStatus) {
  const { data } = await api.patch(`/startups/${id}/status`, { verificationStatus });
  return data;
}

export async function discoverStartupFounders(
  startupId,
  options = { useLlm: true, enableSmtpProbe: false, enablePassiveChecks: true }
) {
  const { data } = await api.post(`/startups/${startupId}/discover-founders`, options, {
    timeout: 180000,
  });
  return data;
}

export async function fetchFounderDossier(founderId) {
  const { data } = await api.get(`/founders/${founderId}`);
  return data;
}

export async function generateFounderDossier(founderId) {
  const { data } = await api.post(
    `/founders/${founderId}/dossier`,
    {},
    { timeout: 120000 }
  );
  return data;
}

export async function runStartupMatching(payload = { explainTopN: 5 }) {
  const { data } = await api.post('/matches/run', payload, {
    timeout: 180000,
  });
  return data;
}

export async function fetchMatches() {
  const { data } = await api.get('/matches');
  return data;
}

export async function fetchEmailConversations() {
  const { data } = await api.get('/emails');
  return data;
}

export async function generateEmailDraft(payload) {
  const { data } = await api.post('/emails/generate', payload, {
    timeout: 120000,
  });
  return data;
}

export async function updateEmailDraft(messageId, payload) {
  const { data } = await api.patch(`/emails/${messageId}`, payload);
  return data;
}

export async function sendTestEmailMessage(messageId) {
  const { data } = await api.post(`/emails/${messageId}/send`, {}, { timeout: 60000 });
  return data;
}

export async function syncInboxReplies(sinceDays = 7) {
  const { data } = await api.post('/emails/sync-replies', { sinceDays }, { timeout: 60000 });
  return data;
}

export async function fetchConversationThread(conversationId) {
  const { data } = await api.get(`/conversations/${conversationId}/messages`);
  return data;
}

export async function fetchConversations() {
  const { data } = await api.get('/conversations');
  return data;
}

export async function updateConversationStatus(conversationId, status) {
  const { data } = await api.patch(`/conversations/${conversationId}/status`, { status });
  return data;
}

export async function fetchMeetings() {
  const { data } = await api.get('/meetings');
  return data;
}

export async function createMeeting(payload) {
  const { data } = await api.post('/meetings', payload);
  return data;
}

export async function updateMeeting(meetingId, payload) {
  const { data } = await api.patch(`/meetings/${meetingId}`, payload);
  return data;
}

export async function fetchDashboardMetrics() {
  const { data } = await api.get('/dashboard');
  return data;
}