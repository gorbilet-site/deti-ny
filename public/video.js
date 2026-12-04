import { preparePortrait } from './portrait-animation.js';
import { speakRussian } from './speech-client.js';

const width = 576;
const height = 1024;
const fps = 30;
const mediaTypes = [
  'video/mp4;codecs=avc1.42001f,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

function withTimeout(promise, interval, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), interval);
    }),
  ]).finally(() => clearTimeout(timer));
}

function chooseRecorder(stream) {
  const options = { videoBitsPerSecond: 1900000, audioBitsPerSecond: 112000 };
  for (const mimeType of mediaTypes) {
    if (!MediaRecorder.isTypeSupported?.(mimeType)) continue;
    try {
      return new MediaRecorder(stream, { ...options, mimeType });
    } catch {
      continue;
    }
  }
  return new MediaRecorder(stream, options);
}

export function prepareAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context || !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream || !window.Worker || !window.WebAssembly) {
    throw new Error('Для создания видео откройте страницу в актуальной версии Chrome, Safari, Firefox или Edge.');
  }
  const audio = new Context();
  const resumed = withTimeout(audio.resume(), 4000, 'Разрешите звук в браузере и попробуйте ещё раз.');
  return { audio, resumed };
}

export async function makeVideo(lines, audio, options) {
  const [drawPortrait, voice] = await Promise.all([
    withTimeout(preparePortrait(), 15000, 'Портрет Деда Мороза загружается слишком долго. Попробуйте ещё раз.'),
    speakRussian(lines, audio, options),
  ]);
  const narration = audio.createBuffer(1, voice.pcm.length, voice.sampleRate);
  narration.copyToChannel(voice.pcm, 0);
  return recordVideo(drawPortrait, voice, narration, audio, options.onCapture);
}

async function recordVideo(drawPortrait, voice, narration, audio, onCapture) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Браузер не смог открыть видеоредактор. Обновите страницу и попробуйте ещё раз.');
  drawPortrait(ctx, 0, { cue: new Float32Array(0), step: voice.step });

  const destination = audio.createMediaStreamDestination();
  const stream = canvas.captureStream(fps);
  destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
  const lead = 0.18;
  const duration = narration.duration + lead + 0.40;
  let recorder;
  let frameTimer;
  let source;
  try {
    recorder = chooseRecorder(stream);
    const chunks = [];
    const recorded = new Promise((resolve, reject) => {
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onstop = () => resolve(chunks);
      recorder.onerror = () => reject(new Error('Браузер прервал запись. Попробуйте ещё раз.'));
    });
    recorder.start();
    const began = audio.currentTime;
    source = audio.createBufferSource();
    source.buffer = narration;
    source.connect(destination);
    source.start(began + lead);
    const draw = () => {
      const elapsed = audio.currentTime - began;
      drawPortrait(ctx, elapsed - lead, voice);
      onCapture(Math.min(1, elapsed / duration));
      if (elapsed < duration) frameTimer = window.setTimeout(draw, 1000 / fps);
      else if (recorder.state === 'recording') recorder.stop();
    };
    draw();
    const parts = await withTimeout(recorded, duration * 1000 + 10000, 'Запись видео остановилась. Оставьте вкладку открытой и попробуйте ещё раз.');
    if (!parts.length) throw new Error('Браузер не создал видеофайл. Попробуйте ещё раз.');
    const type = (recorder.mimeType || parts[0].type).split(';')[0];
    return { file: new Blob(parts, { type }), extension: type === 'video/mp4' ? 'mp4' : 'webm' };
  } finally {
    clearTimeout(frameTimer);
    if (source) source.disconnect();
    if (recorder?.state === 'recording') recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
  }
}
