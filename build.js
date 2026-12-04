import { readFile, readdir, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const staticFiles = await readdir('public', { recursive: true, withFileTypes: true });
const assets = Object.fromEntries(await Promise.all(
  staticFiles.filter((entry) => entry.isFile()).sort((a, b) => a.name.localeCompare(b.name)).map(async (entry) => {
    const path = join(entry.parentPath, entry.name);
    const key = '/' + path.slice('public'.length + 1).replaceAll('\\', '/');
    return [key, (await readFile(path)).toString('base64')];
  }),
));

const sheetFiles = ['afisha.csv', 'settings.csv'];
const localSheets = Object.fromEntries(await Promise.all(sheetFiles.map(async (file) => {
  try {
    return [file, await readFile(join('data', file), 'utf8')];
  } catch (error) {
    if (error.code === 'ENOENT') return [file, null];
    throw error;
  }
})));
const sharedSources = await Promise.all(['public/shared.js', 'public/greeting.js', 'src/defaults.js', 'src/http.js', 'src/speech-assets.js', 'src/sheet.js', 'src/private-sheet.js', 'src/cloudflare-voice.js', 'src/api.js']
  .map(async (path) => (await readFile(path, 'utf8')).replace(/^import .*;\r?\n/gm, '').replace(/^export (?=(?:async )?(?:function|const) )/gm, '')));
const worker = await readFile('src/worker.js', 'utf8');
const assetDeclaration = 'const assets = ' + JSON.stringify(assets) + ';\n' +
  'const localSheets = ' + JSON.stringify(localSheets) + ';';
await Promise.all(['dist/server', 'dist/.openai'].map((path) => mkdir(path, { recursive: true })));
await writeFile('dist/server/index.js', [...sharedSources, assetDeclaration, worker].join('\n\n'));
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
