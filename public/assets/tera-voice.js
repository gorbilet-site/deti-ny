const speech = new URL('../speech/', import.meta.url);
const rate = 44100;
const hop = 3072;
const graphs = [
  ['text_encoder.onnx', 14157164],
  ['duration_predictor.onnx', 913260],
  ['sampler_distilled_cfg3_8step.onnx', 128661920],
  ['vocoder.onnx', 50801897],
];
function encode(text, indexer, Tensor) {
  const ids = Array.from(text.normalize('NFKD'), (char) => indexer[char.codePointAt(0)] ?? -1)
    .filter((id) => id >= 0);
  return [
    new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    new Tensor('float32', new Float32Array(ids.length).fill(1), [1, 1, ids.length]),
  ];
}

async function download(name, size, report) {
  const response = await fetch(new URL(name, speech));
  if (!response.ok || !response.body) throw new Error('Voice asset unavailable: ' + name);
  if (!size) return response.arrayBuffer();
  const bytes = new Uint8Array(size);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes.set(value, offset);
      offset += value.length;
      report(value.length);
    }
  } finally { reader.releaseLock(); }
  if (offset !== size) throw new Error('Incomplete voice asset: ' + name);
  return bytes.buffer;
}

export async function makeTeraVoice(runtime, report, styleName = 'ru_m5.bin') {
  const { InferenceSession, Tensor } = runtime;
  const total = graphs.reduce((sum, [, size]) => sum + size, 0);
  let progress = 0;
  const [indexer, style, sessions] = await Promise.all([
    fetch(new URL('./tera-unicode-index.json', import.meta.url)).then((r) => {
      if (!r.ok) throw new Error('Text index unavailable');
      return r.json();
    }),
    download(styleName),
    Promise.all(graphs.map(async ([name, size]) => {
      const model = await download(name, size, (bytes) => {
        progress += bytes;
        report(progress / total);
      });
      return InferenceSession.create(model, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
    })),
  ]);
  if (style.byteLength !== 51712 || indexer.length !== 65536) throw new Error('Invalid voice assets');
  const style_ttl = new Tensor('float32', new Float32Array(style, 0, 12800), [1, 50, 256]);
  const style_dp = new Tensor('float32', new Float32Array(style, 51200, 128), [1, 8, 16]);
  const [encoder, duration, sampler, vocoder] = sessions;
  const first = (result) => Object.values(result)[0];
  const float = (values, shape) => new Tensor('float32', values, shape);
  return async (text, pace) => {
    const marked = '<ru>' + text + '</ru>';
    const [text_ids, text_mask] = encode(marked, indexer, Tensor);
    const [durationIds, durationMask] = encode(marked.replaceAll('+', ''), indexer, Tensor);
    const result = await duration.run({ text_ids: durationIds, style_dp, text_mask: durationMask });
    const seconds = first(result).data[0] / 1.05 * pace;
    if (!Number.isFinite(seconds) || seconds < 0.1 || seconds > 24) throw new Error('Unexpected predicted speech duration');
    const text_emb = first(await encoder.run({ text_ids, text_mask, style_ttl }));
    const length = Math.ceil(seconds * rate / hop);

    const noise = new Float32Array(144 * length);
    let state = 1234;
    function nextSample() {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 4294967296;
    }
    for (let i = 0; i < noise.length; i += 2) {
      const radius = Math.sqrt(-2 * Math.log(Math.max(Number.EPSILON, nextSample())));
      const angle = 2 * Math.PI * nextSample();
      noise[i] = radius * Math.cos(angle);
      noise[i + 1] = radius * Math.sin(angle);
    }
    const latent = first(await sampler.run({
      initial_latent: float(noise, [1, 144, length]), text_emb, text_mask, style_ttl,
      latent_mask: float(new Float32Array(length).fill(1), [1, 1, length]),
      guidance: float(Float32Array.of(3), [1]),
    }));
    const { data } = first(await vocoder.run({ latent }));
    const pcm = data.slice(0, Math.round(seconds * rate) + Math.round(0.055 * rate));
    if (!pcm.some((sample) => Math.abs(sample) > 0.015)) throw new Error('Voice returned silence');
    return { pcm, rate };
  };
}
