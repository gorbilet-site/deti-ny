import { cloudVoiceConfigured, cloudVoicePath, readGreetingRequest, synthesizeCloudGreeting } from '../src/cloudflare-voice.js';

const commonHeaders = { 'Cache-Control': 'no-store', Vary: 'Origin', 'X-Content-Type-Options': 'nosniff' };

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== cloudVoicePath) {
      return new Response(null, { status: 404, headers: commonHeaders });
    }
    const origin = request.headers.get('Origin');
    if (!origin || origin !== env.SITE_ORIGIN) {
      return new Response(null, { status: 403, headers: commonHeaders });
    }
    const headers = { ...commonHeaders, 'Access-Control-Allow-Origin': origin };
    const fail = (message, status, details) => Response.json({ message }, { status, headers: { ...headers, ...details } });
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: {
        ...headers,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
      } });
    }
    if (request.method !== 'POST') return fail('Метод недоступен.', 405, { Allow: 'POST, OPTIONS' });
    const { greeting, message, status } = await readGreetingRequest(request);
    if (!greeting) return fail(message, status);
    if (!cloudVoiceConfigured(env) || !env.VOICE_PER_VISITOR || !env.VOICE_PER_SITE) {
      return fail('Облачная озвучка пока недоступна.', 503);
    }
    try {
      const visitor = request.headers.get('CF-Connecting-IP') || 'unknown';
      const local = await env.VOICE_PER_VISITOR.limit({ key: visitor });
      const site = local.success && (await env.VOICE_PER_SITE.limit({ key: 'greeting' })).success;
      if (!site) return fail('Слишком много запросов. Попробуйте через минуту.', 429, { 'Retry-After': '60' });
      const audio = await synthesizeCloudGreeting(greeting, env);
      return new Response(audio.body, {
        headers: { ...headers, 'Content-Type': audio.headers.get('Content-Type') },
      });
    } catch (error) {
      console.warn('Cloud voice:', error.message);
      return fail('Облачная озвучка временно недоступна. Попробуйте ещё раз.', 502);
    }
  },
};
