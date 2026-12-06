import axios from 'axios';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const BACKEND_ROOT = API_BASE.replace(/\/api$/, '');

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
});

export async function fetchSystemHealth() {
  const { data } = await axios.get(`${BACKEND_ROOT}/health`, { timeout: 5000 });
  return data;
}
