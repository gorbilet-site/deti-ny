let voiceWorker;
let nextRequest = 0;

function prepareVoiceInWorker(lines, { onDownload, onSpeech }, recording) {
  const worker = voiceWorker ??= new Worker(new URL('./assets/ded-moroz-speech-worker.js', import.meta.url), { type: 'module' });
  const request = ++nextRequest;
  return new Promise((resolve, reject) => {
    const limit = setTimeout(() => fail('Озвучка готовится слишком долго. Попробуйте ещё раз.'), 300000);
    const cleanup = () => {
      clearTimeout(limit);
      worker.removeEventListener('message', receive);
      worker.removeEventListener('error', unavailable);
    };
    const fail = (message) => {
      cleanup();
      worker.terminate();
      if (voiceWorker === worker) voiceWorker = undefined;
      reject(new Error(message));
    };
    const receive = ({ data }) => {
      if (data.request !== request) return;
      if (data.progress !== undefined) {
        onDownload(data.progress);
      } else if (data.recordingVoice !== undefined) {
        onSpeech(data.recordingVoice);
      } else if (data.error) {
        fail('Не удалось подготовить голос Деда Мороза. Попробуйте ещё раз.');
      } else if (data.pcm instanceof Float32Array && data.pcm.length > 0 &&
          data.cue instanceof Float32Array && data.cue.length > 0 && data.step > 0) {
        cleanup();
        resolve(data);
      } else {
        fail('Не удалось получить запись голоса. Попробуйте ещё раз.');
      }
    };
    const unavailable = () => fail('Не удалось загрузить голос Деда Мороза. Попробуйте ещё раз.');
    worker.addEventListener('message', receive);
    worker.addEventListener('error', unavailable);
    worker.postMessage({ request, lines, recording }, recording ? [recording.pcm.buffer] : []);
  });
}

export async function speakRussian(lines, audio, options) {
  const { voiceApiUrl, input, onSpeech } = options;
  if (!voiceApiUrl) return prepareVoiceInWorker(lines, options);

  let response;
  try {
    response = await fetch(voiceApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(63000),
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw error;
    throw new Error('Не удалось связаться с сервисом озвучки. Попробуйте ещё раз.');
  }
  if (!response.ok) {
    const { message } = await response.json().catch(() => ({}));
    throw new Error(message || 'Не удалось получить облачную озвучку.');
  }
  let decoded;
  try {
    decoded = await audio.decodeAudioData(await response.arrayBuffer());
  } catch {
    throw new Error('Не удалось открыть звуковую дорожку.');
  }
  if (decoded.duration <= 0 || decoded.duration > 90) throw new Error('Получена звуковая дорожка неожиданной длины.');
  onSpeech(0);
  return prepareVoiceInWorker(lines, options, {
    pcm: decoded.getChannelData(0).slice(),
    sampleRate: decoded.sampleRate,
  });
}
