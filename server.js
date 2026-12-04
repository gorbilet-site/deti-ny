import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createApi } from './src/api.js';
import { failure, pathFor, serveAsset } from './src/http.js';
import { speechAsset } from './src/speech-assets.js';

const publicDirectory = new URL('./public/', import.meta.url);
const assets = new Map(
  readdirSync(publicDirectory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = entry.parentPath + '/' + entry.name;
      const path = file.slice(fileURLToPath(publicDirectory).length).replaceAll('\\', '/').replace(/^\//, '');
      return ['/' + path, readFileSync(file)];
    }),
);
const api = createApi({
  hasAsset: (path) => assets.has(path),
  readLocalCsv: async (name) => {
    try {
      return await readFile(new URL('./data/' + name, import.meta.url), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  },
});

const server = createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method;
    const origin = process.env.PUBLIC_ORIGIN || 'http://' + (incoming.headers.host || 'localhost');
    if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//')) {
      outgoing.writeHead(400).end();
      return;
    }
    const request = new Request(new URL(incoming.url, origin), {
      method,
      headers: incoming.headers,
      ...(!['GET', 'HEAD'].includes(method) ? { body: Readable.toWeb(incoming), duplex: 'half' } : {}),
    });
    const path = pathFor(request);
    const response = path.startsWith('/api/')
      ? await api(request, process.env, incoming.socket.remoteAddress || 'local')
      : path.startsWith('/speech/')
        ? await speechAsset(request, path)
        : path ? serveAsset(request, path, (name) => assets.get(name)) : failure();
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end();
  }
});
server.requestTimeout = 40000;
server.headersTimeout = 15000;
const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => {
  const localHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  console.log('Лендинг: http://' + localHost + ':' + server.address().port);
});