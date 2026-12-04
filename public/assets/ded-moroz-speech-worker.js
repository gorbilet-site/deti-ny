import createPiperPhonemize from './piper-phonemize.js';
import { makeMouthTracker } from './ded-moroz-mouth-timing.js';
import { makeVocaVoice } from './tiny-voca-voice.js';
import { makeRussianPronunciation, spokenText } from './russian-pronunciation.js';

const weightCount = 3;
const delivery = [
  { pace: 0.96, pause: 0.23 },
  { pace: 0.94, pause: 0.27 },
  { pace: 0.98, pause: 0.35 },
  { pace: 0.96, pause: 0.25 },
  { pace: 0.98, pause: 0.18 },
];
const speech = new URL('../speech/', import.meta.url);

let runtime;
let voice;
let mouthTracker;
let phonemeAssets;
let pronunciation;

async function loadRuntime() {
  const ort = await import('../speech/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = speech.href;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  return ort;
}

async function getBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Voice asset unavailable');
  return response.arrayBuffer();
}

async function makePhonemizer() {
  const [data, wasm] = await Promise.all([
    getBytes(new URL('piper_phonemize.data', speech)),
    getBytes(new URL('piper_phonemize.wasm', speech)),
  ]);
  let phonemes;
  const engine = await createPiperPhonemize({
    wasmBinary: wasm,
    getPreloadedPackage: () => data,
    print(line) { phonemes.push(...JSON.parse(line).phonemes); },
    printErr(message) { console.warn(message); },
  });
  return (text) => {
    phonemes = [];
    engine.callMain([
      '--language', 'ru', '--espeak_data', '/espeak-ng-data',
      '--input', JSON.stringify([{ text }]),
    ]);
    return phonemes;
  };
}

function assemble(segments, sampleRate) {
  const tail = Math.round(sampleRate * 0.32);
  const total = segments.reduce((sum, segment) => sum + segment.waveform.length + segment.pause, tail);
  const step = segments[0].step;
  const pcm = new Float32Array(total);
  const cue = new Float32Array(Math.ceil(total / sampleRate / step) * weightCount);
  let offset = 0;
  for (const { waveform, cue: weights, pause } of segments) {
    pcm.set(waveform, offset);
    cue.set(weights, Math.round(offset / sampleRate / step) * weightCount);
    offset += waveform.length + pause;
  }
  return { pcm, cue, step, sampleRate };
}

async function prepareVoice(request, lines, recording) {
  mouthTracker ??= makeMouthTracker();
  if (recording) {
    phonemeAssets ??= makePhonemizer();
    const [track, phonemesFor] = await Promise.all([mouthTracker, phonemeAssets]);
    const text = spokenText(lines.join(' ')).replace(/\+/gu, '').replace(/[\[\]]/gu, ' ');
    const { pcm, sampleRate } = recording;
    return { pcm, sampleRate, ...track(pcm, sampleRate, phonemesFor(text)) };
  }

  runtime ??= loadRuntime();
  voice ??= runtime.then((ort) => makeVocaVoice(ort, (progress) => self.postMessage({ request, progress })));
  pronunciation ??= runtime.then(makeRussianPronunciation);
  const [track, { synthesize, sampleRate }, pronounce] = await Promise.all([mouthTracker, voice, pronunciation]);
  const segments = [];
  for (const [index, line] of lines.entries()) {
    self.postMessage({ request, recordingVoice: index / lines.length });
    const { marked } = await pronounce(line);
    const { pace, pause } = delivery[index] ?? { pace: 0.97, pause: 0.22 };
    const sentences = await synthesize(marked, pace);
    for (const [part, { pcm, phones }] of sentences.entries()) {
      const gap = part === sentences.length - 1 ? pause : 0.13;
      segments.push({ waveform: pcm, pause: Math.round(gap * sampleRate), ...track(pcm, sampleRate, phones) });
    }
  }
  return assemble(segments, sampleRate);
}

self.onmessage = async ({ data: { request, lines, recording } }) => {
  try {
    const result = await prepareVoice(request, lines, recording);
    self.postMessage({ request, ...result }, [result.pcm.buffer, result.cue.buffer]);
  } catch (error) {
    console.error('Russian speech:', error);
    self.postMessage({ request, error: true });
  }
};
