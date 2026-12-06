import axios from 'axios';
import { env } from '../config/env.js';

export const aiHttp = axios.create({
  baseURL: env.aiServiceUrl,
  timeout: 15000,
});

export async function checkAiServiceHealth() {
  const { data } = await aiHttp.get('/health', { timeout: 3000 });
  return data;
}
