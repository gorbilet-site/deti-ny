import { vocaPhonemes } from './voca-phonemes.js';

const assets = new URL('../speech/', import.meta.url);

async function loadAsset(name) {
  const response = await fetch(new URL(name, assets));
  if (!response.ok) throw new Error('Voice asset unavailable: ' + name);
  return response;
}

async function loadWeights(onDownload) {
  const response = await loadAsset('tiny-voca-ru.onnx');
  const size = Number(response.headers.get('Content-Length'));
  if (!size || !response.body || response.headers.get('Content-Encoding')) return response.arrayBuffer();
  const reader = response.body.getReader();
  const data = new Uint8Array(size);
  let offset = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    data.set(value, offset);
    offset += value.length;
    onDownload(offset / size);
  }
  if (offset !== size) throw new Error('Incomplete voice model');
  return data;
}

function splitToFit(text, maxTokens) {
  const tokens = vocaPhonemes(text);
  if (tokens.length <= maxTokens) return tokens.length ? [tokens] : [];
  const words = text.split(/\s+/u);
  if (words.length <= 1) throw new Error('One word exceeds the speech model input size');
  const middle = Math.floor(words.length / 2);
  return [...splitToFit(words.slice(0, middle).join(' '), maxTokens),
    ...splitToFit(words.slice(middle).join(' '), maxTokens)];
}

function mouthPhones(tokens) {
  const phones = [];
  for (const [phone, stressed] of tokens) {
    if (phone.startsWith('<')) continue;
    if (stressed) phones.push('ˈ');
    phones.push(phone === 'ts' ? 's' : phone === 'tɕ' ? 'ɕ' : phone.replace(/ʲ$/u, ''));
  }
  return phones;
}

function finishAudio(samples) {
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  if (!Number.isFinite(peak) || peak < 0.001) throw new Error('Voice returned silence');
  const gain = Math.min(1, 0.96 / peak);
  for (let index = 0; index < samples.length; index++) {
    const fade = Math.min(1, index / 120, (samples.length - 1 - index) / 160);
    samples[index] *= gain * fade;
  }
  return samples;
}

export async function makeVocaVoice({ InferenceSession, Tensor }, onDownload) {
  const [metadata, weights] = await Promise.all([
    loadAsset('tiny-voca-ru.json').then((response) => response.json()),
    loadWeights(onDownload),
  ]);
  const session = await InferenceSession.create(weights, { executionProviders: ['wasm'] });
  const symbolIds = new Map(metadata.symbols.map((symbol, index) => [symbol, BigInt(index)]));
  const male = new Tensor('int64', BigInt64Array.of(BigInt(metadata.voices.indexOf('M'))), [1]);
  const scalar = (value) => new Tensor('float32', Float32Array.of(value), [1]);
  const pitchShift = scalar(0);
  const pitchRange = scalar(1);
  const sentences = /[^.!?…]+[.!?…]*|[.!?…]+/gu;
  return {
    sampleRate: metadata.sample_rate,
    async synthesize(text, pace) {
      const segments = [];
      const speed = scalar(pace);
      for (const sentence of text.match(sentences) ?? []) {
        for (const tokens of splitToFit(sentence.trim(), metadata.max_tokens - 12)) {
          const shape = [1, tokens.length];
          const tokenIds = BigInt64Array.from(tokens, ([phone]) => symbolIds.get(phone));
          const stresses = BigInt64Array.from(tokens, ([, level]) => BigInt(level));
          const result = await session.run({
            tokens: new Tensor('int64', tokenIds, shape),
            stress: new Tensor('int64', stresses, shape),
            voice: male,
            speed,
            pitch_shift: pitchShift,
            pitch_range: pitchRange,
          });
          segments.push({ pcm: finishAudio(result.audio.data), phones: mouthPhones(tokens) });
        }
      }
      if (!segments.length) throw new Error('No Russian speech in the input');
      return segments;
    },
  };
}
