import { API_ENABLED, apiRequest } from './api';

export async function requestAIChat({ prompt, history = [], menu }) {
  if (!API_ENABLED) throw new Error('FoodMind AI is unavailable.');
  const body = await apiRequest('/ai/chat', { method: 'POST', body: { prompt, history, menu } });
  return {
    reply: typeof body.reply === 'string' ? body.reply : '',
    title: typeof body.title === 'string' ? body.title : '',
    recommendations: Array.isArray(body.recommendations) ? body.recommendations : [],
    suggestions: Array.isArray(body.suggestions) ? body.suggestions : [],
    source: body.source || 'gemini',
  };
}
