const ortFiles = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/';
const piperFiles = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/';
const vocaFiles = 'https://huggingface.co/egnch/tiny-voca-ru/resolve/406538817cc365e55b6571c12b81ca74e4cb878c/onnx/';
const accentFiles = 'https://huggingface.co/TeraSpace/TeraTTSv2/resolve/4c3bf2eb99c148cb657af10bd3bf717befb714c8/ruaccent/nn/nn_accent/';
const pronunciationFiles = 'https://raw.githubusercontent.com/yilbegan/tiny-voca-ru/ce5da767253437bc7dba4c1bf1d6cfc11091b865/src/tiny_voca_ru/frontend/data/';
const binary = 'application/octet-stream';

export const speechFiles = Object.freeze({
  'ort.wasm.min.mjs': [ortFiles, 'text/javascript; charset=utf-8'],
  'ort-wasm-simd-threaded.mjs': [ortFiles, 'text/javascript; charset=utf-8'],
  'ort-wasm-simd-threaded.wasm': [ortFiles, 'application/wasm'],
  'piper_phonemize.wasm': [piperFiles, 'application/wasm'],
  'piper_phonemize.data': [piperFiles, 'application/octet-stream'],
  'tiny-voca-ru.onnx': [vocaFiles, binary, 'model.onnx'],
  'tiny-voca-ru.json': [vocaFiles, 'application/json; charset=utf-8', 'model.json'],
  'ru-accent.onnx': [accentFiles, binary, 'model.onnx'],
  'ru-stress.txt.gz': [pronunciationFiles, binary, 'stress.txt.gz'],
});

export async function speechAsset(request, path, fetcher = (...args) => fetch(...args)) {
  const name = path.slice('/speech/'.length);
  if (!Object.hasOwn(speechFiles, name)) return new Response(null, { status: 404 });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const [, type] = speechFiles[name];
  try {
    const source = await fetcher(speechSource(name), {
      method: request.method,
      redirect: 'follow',
    });
    if (source.status !== 200 || source.headers.get('content-type')?.includes('text/html')) {
      void source.body?.cancel();
      return new Response(null, { status: 502 });
    }
    const headers = new Headers({
      'Content-Type': type,
      'Cache-Control': 'public, max-age=2592000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    const length = source.headers.get('content-length');
    if (length && !source.headers.get('content-encoding')) headers.set('Content-Length', length);
    return new Response(source.body, { headers });
  } catch {
    return new Response(null, { status: 502 });
  }
}

export function speechSource(name) {
  const [base, , filename = name] = speechFiles[name];
  return base + filename + (base.startsWith('https://huggingface.co/') ? '?download=true' : '');
}
