import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createApi } from './src/api.js';
import { speechSource } from './src/speech-assets.js';

const output = 'dist/pages';
const speechDir = join(output, 'speech');
const voiceCache = 'dist/voice-cache';
const voiceChecksums = {
  'ort-wasm-simd-threaded.mjs': 'e9ba2350c370278fc90108f1514fb9ce6a4051341ab977b5b0dca7eca9e78dfa',
  'ort-wasm-simd-threaded.wasm': '06b3f98e5aa2fffec1e3ac57a48bf1073828c6624e14d210750bc596c2e35d65',
  'ort.wasm.min.mjs': '5118f6b62b123b74a7af80dccd6dc96d3651a39d02b37edfc0d9831982f1f898',
  'ru-accent.onnx': '4e393144e45626f6f1062a0784ef06f921b97321a8e7b87ac2a09a892286500a',
  'ru-stress.txt.gz': '5db248f5131abe59bf7b20a6ee1ffec8f946bfeb7e5bb69cbe6c6a6a1735e539',
  'tiny-voca-ru.onnx': '52427c7cba5cd0ae92634d93fd52ed7fb42935617bb3393f0d89a9d069210f42',
  'tiny-voca-ru.json': '7d2e5e81352cc4bf84dad569dc52ce5d1e444e3010685564bdb68b38c68d5ee7',
};
const hasMaxMark = await access('public/assets/max-mark.svg').then(() => true, () => false);
const api = createApi({
  hasAsset: (path) => path === '/assets/max-mark.svg' && hasMaxMark,
  readLocalCsv: (name) => readFile(join('data', name), 'utf8'),
});
const env = {
  ...process.env,
  SHEETS_FEED_URL: '',
  SITE_SETTINGS_URL: '',
  SHEETS_SEASON_START_YEAR: process.env.SHEETS_SEASON_START_YEAR || '2026',
};

async function writeSiteData(name) {
  const request = new Request('http://localhost/api/' + name);
  const response = await api(request, env);
  if (!response.ok) {
    throw new Error(name === 'events' ? 'Не удалось прочитать афишу. Проверьте параметры закрытой таблицы и права на чтение.'
      : 'Не удалось подготовить настройки сайта.');
  }
  const data = await response.json();
  if (name === 'config') {
    data.voiceApiUrl = '';
    for (const key of ['balloonLogo', 'textLogo', 'maxMark']) {
      if (data[key].startsWith('/assets/')) data[key] = '.' + data[key];
    }
  }
  const json = JSON.stringify(data);
  const sourceId = env.SHEETS_SPREADSHEET_ID?.trim();
  if (sourceId && json.includes(sourceId)) throw new Error('Публичные данные содержат адрес исходной таблицы.');
  await writeFile(join(output, 'data', name + '.json'), json);
}

async function voiceChecksum(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function downloadVoiceFile(name, destination) {
  const partial = destination + '.partial';
  try {
    const response = await fetch(speechSource(name), { signal: AbortSignal.timeout(180000) });
    if (!response.ok || !response.body || response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel();
      throw new Error('HTTP ' + response.status);
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
    if (await voiceChecksum(partial) !== voiceChecksums[name]) {
      throw new Error('контрольная сумма файла не совпадает');
    }
    await rename(partial, destination);
  } finally {
    await rm(partial, { force: true });
  }
}

async function writeVoiceFile(name) {
  const destination = join(speechDir, name);
  if (!Object.hasOwn(voiceChecksums, name)) throw new Error('Нет контрольной суммы для файла ' + name);
  if (await voiceChecksum(destination).catch(() => null) === voiceChecksums[name]) return;
  const cached = join(voiceCache, name);
  if (await voiceChecksum(cached).catch(() => null) === voiceChecksums[name]) {
    await cp(cached, destination);
    return;
  }
  for (let attempt = 1; ; attempt++) {
    try {
      await downloadVoiceFile(name, destination);
      return;
    } catch (error) {
      if (attempt === 3) throw new Error('Не удалось загрузить модель или библиотеку ' + name, { cause: error });
      await delay(attempt * 1000);
    }
  }
}

await cp('public', output, { recursive: true });
await Promise.all([
  mkdir(join(output, 'data'), { recursive: true }),
  mkdir(speechDir, { recursive: true }),
  mkdir(voiceCache, { recursive: true }),
]);
const html = await readFile('public/index.html', 'utf8');
const hosting = '<html lang="ru" data-hosting="pages">';
const oldVoiceFiles = [
  'duration_predictor.onnx', 'piper_phonemize.data', 'piper_phonemize.wasm', 'ru_m5.bin',
  'sampler_distilled_cfg3_8step.onnx', 'text_encoder.onnx', 'vocoder.onnx',
];
const builtFiles = await readdir(speechDir);
await Promise.all([
  writeFile(join(output, 'index.html'), html.replace('<html lang="ru">', hosting)),
  writeSiteData('config'),
  writeSiteData('events'),
  ...Object.keys(voiceChecksums).map(writeVoiceFile),
  ...oldVoiceFiles.filter((name) => builtFiles.includes(name))
    .map((name) => rename(join(speechDir, name), join(voiceCache, name))),
]);
console.log('Сборка GitHub Pages готова в ' + output + '.');
