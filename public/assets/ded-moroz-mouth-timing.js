import { Classifier } from './viseme-classifier.js';
import { MFCC } from './viseme-mfcc.js';
import { Training } from './viseme-training.js';

const sampleRate = 16000;
const hop = 256;
const step = hop / sampleRate;
const silence = 14;
const classes = [
  'aɑʌæɐəɜ', 'eɛɘ', 'iɪɨɯ', 'oɔɵ', 'uʊʉ',
  'pbm', 'sz', 'θð', 'tdnlɭɫ', 'fv', 'kgɡxɣhɦ', 'ŋɲ', 'rɾʀɹɻ', 'ɕɕʂʐʃʒt͡ʃd͡ʒ',
];
const articulations = [
  [0.83, 0.10, 0.03], [0.25, 0.69, 0.02], [0.02, 0.60, 0.00],
  [0.20, 0.01, 0.75], [0.02, 0.00, 0.82],
  [0.00, 0.00, 0.00], [0.00, 0.29, 0.04], [0.03, 0.45, 0.00],
  [0.04, 0.29, 0.00], [0.02, 0.37, 0.00], [0.13, 0.24, 0.02],
  [0.07, 0.16, 0.00], [0.13, 0.26, 0.00], [0.06, 0.25, 0.18],
  [0.00, 0.00, 0.00],
];

function classifyPhones(phones) {
  const tokens = [{ id: silence, weight: 0.8 }];
  let stressed = false;
  for (const phone of phones) {
    if (phone === 'ˈ' || phone === 'ˌ') {
      stressed = true;
      continue;
    }
    if (/^[\s.!,;:?…-]+$/u.test(phone)) {
      if (phone.trim()) {
        const previous = tokens.at(-1);
        const weight = /[.!?…]/u.test(phone) ? 2.8 : 1.65;
        if (previous.id === silence) previous.weight = Math.max(previous.weight, weight);
        else tokens.push({ id: silence, weight });
      }
      stressed = false;
      continue;
    }
    const id = phone === 'j' ? 2 : classes.findIndex((characters) => characters.includes(phone));
    if (id < 0) continue;
    const weight = id < 5 ? (stressed ? 1.57 : 1.19) : id === 5 || id === 6 || id === 13 ? 0.79 : 0.74;
    tokens.push({ id, weight });
    stressed = false;
  }
  if (tokens.at(-1).id !== silence) tokens.push({ id: silence, weight: 0.9 });
  return tokens;
}

export async function makeMouthTracker(path = new URL('./viseme-model.data', import.meta.url).href) {
  const { model } = await new Training().loadModel(path);
  const classifier = new Classifier();
  classifier.import({ model });
  const mfcc = new MFCC({ speakerMeanHz: 120 });
  return (pcm, frequency, phones) => trackMouth(pcm, frequency, phones, classifier, mfcc);
}

function trackMouth(pcm, frequency, phones, classifier, mfcc) {
  const ratio = frequency / sampleRate;
  const samples = new Float32Array(Math.ceil(pcm.length / ratio));
  const spectrumSamples = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(pcm.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let value = 0;
    for (let j = start; j < end; j++) value += pcm[j];
    samples[i] = value / (end - start);
    spectrumSamples[i] = samples[i] - 0.97 * (samples[i - 1] || 0);
  }
  const count = Math.ceil(samples.length / hop);
  const frame = new Float32Array(512);
  const coefficients = new Float32Array(12);
  const level = new Float32Array(count);
  const accumulated = Array.from({ length: 15 }, () => new Float32Array(count + 1));
  for (let i = 0; i < count; i++) {
    const begin = i * hop - hop;
    let power = 0;
    for (let j = 0; j < frame.length; j++) {
      const index = begin + j;
      frame[j] = spectrumSamples[index] || 0;
      const sample = samples[index] || 0;
      power += sample * sample;
    }
    const loudness = Math.sqrt(power / frame.length);
    level[i] = loudness;
    mfcc.compute(frame, coefficients);
    for (let j = 0; j < coefficients.length; j++) coefficients[j] = Math.tanh(coefficients[j]);
    const { distances } = classifier.predict(coefficients);
    const best = new Float32Array(15).fill(Infinity);
    for (let j = 0; j < distances.length; j++) {
      const id = classifier.prototypes[j].viseme;
      best[id] = Math.min(best[id], distances[j]);
    }
    const minimum = Math.min(...best);
    const quiet = 1 - Math.min(1, loudness / 0.015);
    for (let id = 0; id < best.length; id++) {
      const delta = Math.min(2.4, Math.log1p(Math.max(0, best[id] - minimum) / 8));
      const acousticCost = id === silence ? (1 - quiet) * 2.6 : delta * (1 - quiet * 0.69) + quiet * (id < 5 ? 2.5 : 0.55);
      accumulated[id][i + 1] = accumulated[id][i] + acousticCost;
    }
  }

  const tokens = classifyPhones(phones);
  const total = tokens.reduce((sum, item) => sum + item.weight, 0);
  const durations = tokens.map(({ weight }) => count * weight / total);
  let cost = new Float32Array(count + 1).fill(Infinity);
  cost[0] = 0;
  let center = 0;
  const path = [];
  for (const [index, token] of tokens.entries()) {
    const expected = durations[index];
    center += expected;
    const next = new Float32Array(count + 1).fill(Infinity);
    const previous = new Uint16Array(count + 1);
    const remaining = tokens.length - index - 1;
    const tolerance = 36 + Math.ceil(count * 0.12);
    const lo = remaining ? Math.max(index + 1, Math.floor(center - tolerance)) : count;
    const hi = remaining ? Math.min(count - remaining, Math.ceil(center + tolerance)) : count;
    const maxLength = Math.ceil(expected * (token.id === silence ? 4.5 : 2.7)) + (token.id === silence ? 32 : 4);
    const prefix = accumulated[token.id];
    for (let end = lo; end <= hi; end++) {
      for (let length = 1; length <= Math.min(end, maxLength); length++) {
        const start = end - length;
        const scaled = (length - expected) / (expected + 1.5);
        const value = cost[start] + (prefix[end] - prefix[start]) * 0.74 + scaled * scaled * 1.8;
        if (value < next[end]) {
          next[end] = value;
          previous[end] = start;
        }
      }
    }
    cost = next;
    path.push(previous);
  }
  const cue = new Float32Array(count * 3);
  if (!Number.isFinite(cost[count])) {
    let i = 0;
    for (const [index, { id }] of tokens.entries()) {
      const until = Math.min(count, Math.round(durations.slice(0, index + 1).reduce((a, b) => a + b, 0)));
      while (i < until) setFrame(i++, id);
    }
  } else {
    let end = count;
    for (let j = tokens.length - 1; j >= 0; j--) {
      const start = path[j][end];
      for (let i = start; i < end; i++) setFrame(i, tokens[j].id);
      end = start;
    }
  }
  function setFrame(i, id) {
    const loudness = Math.max(level[i], (level[i - 1] || 0) * 0.76, (level[i + 1] || 0) * 0.76);
    const activity = Math.min(1, loudness / 0.022);
    const strength = id < 5 ? 0.68 + 0.32 * activity : 0.40 + 0.60 * activity;
    for (let j = 0; j < 3; j++) {
      cue[i * 3 + j] = articulations[id][j] * strength * Math.min(1, loudness / 0.007);
    }
  }
  return { cue, step };
}
