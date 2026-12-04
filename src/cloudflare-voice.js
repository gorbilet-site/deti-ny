import { makeGreeting, readGreetingInput } from '../public/greeting.js';

export const cloudVoicePath = '/api/voice';
const voiceModel = 'minimax/speech-2.8-hd';
const defaultVoice = 'Russian_ReliableMan';

export function cloudVoiceConfigured(env) {
  return /^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID || '') && Boolean(env.CLOUDFLARE_API_TOKEN?.trim());
}

async function readGreetingJson(request) {
  const limit = 2048;
  if (!request.body || Number(request.headers.get('content-length')) > limit) throw new Error('size');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    size += value.byteLength;
    if (size > limit) {
      void reader.cancel();
      throw new Error('size');
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function readGreetingRequest(request) {
  const invalidForm = 'Проверьте заполнение формы.';
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    return { status: 415, message: invalidForm };
  }
  let input;
  try {
    input = await readGreetingJson(request);
  } catch {
    return { status: 400, message: invalidForm };
  }
  try {
    return { greeting: readGreetingInput(input) };
  } catch (error) {
    return { status: 400, message: error.message };
  }
}

export function cloudSpeechText(greeting) {
  return makeGreeting(greeting).lines.join(' ')
    .replace(/\+([аеёиоуыэюя])/giu, '$1\u0301')
    .replace(/[«»“”"„]/gu, '')
    .replace(/[\[\]<>]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function cloudAudioUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/(?:\.(?:r2\.dev|r2\.cloudflarestorage\.com|aig\.cloudflare\.com))$/u.test(url.hostname)) {
    throw new Error('Cloudflare AI returned an invalid audio address');
  }
  return url;
}

export async function synthesizeCloudGreeting(greeting, env, fetcher = fetch) {
  if (!cloudVoiceConfigured(env)) throw new Error('Cloudflare AI credentials are missing');
  const headers = {
    Authorization: 'Bearer ' + env.CLOUDFLARE_API_TOKEN.trim(),
    'Content-Type': 'application/json',
    'cf-aig-skip-cache': 'true',
    'cf-aig-collect-log-payload': 'false',
    'cf-aig-max-attempts': '1',
  };
  if (env.CLOUDFLARE_GATEWAY_ID) headers['cf-aig-gateway-id'] = env.CLOUDFLARE_GATEWAY_ID.trim();
  const signal = AbortSignal.timeout(55000);
  const response = await fetcher('https://api.cloudflare.com/client/v4/accounts/' + env.CLOUDFLARE_ACCOUNT_ID + '/ai/run', {
    method: 'POST',
    redirect: 'error',
    headers,
    signal,
    body: JSON.stringify({
      model: voiceModel,
      input: {
        text: cloudSpeechText(greeting),
        voice_id: env.CLOUDFLARE_VOICE_ID?.trim() || defaultVoice,
        format: 'mp3',
        sample_rate: 44100,
        emotion: 'calm',
        speed: 0.92,
        volume: 1,
        pitch: -1,
      },
    }),
  });
  if (!response.ok) {
    void response.body?.cancel();
    throw new Error('Cloudflare AI Gateway HTTP ' + response.status);
  }
  const result = await response.json();
  if (result.success === false || typeof result.result?.audio !== 'string') {
    throw new Error('Cloudflare AI did not return an audio file');
  }

  const audio = await fetcher(cloudAudioUrl(result.result.audio), { redirect: 'error', signal });
  const type = audio.headers.get('content-type')?.split(';')[0];
  if (!audio.ok || !audio.body || !['audio/mpeg', 'audio/mp3', 'application/octet-stream'].includes(type)) {
    void audio.body?.cancel();
    throw new Error('Cloudflare audio download failed');
  }
  return new Response(audio.body, {
    headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
