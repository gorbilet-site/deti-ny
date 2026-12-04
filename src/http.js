const types = Object.freeze({
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  webp: 'image/webp',
  woff2: 'font/woff2',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  data: 'application/octet-stream',
  mp4: 'video/mp4',
  json: 'application/json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
});
export const failure = () => new Response('Страница не найдена.', {
  status: 404,
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
});

export function serveAsset(request, path, read) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const ext = path.split('.').at(-1).toLowerCase();
  if (!Object.hasOwn(types, ext)) return failure();
  const bytes = read(path);
  if (!bytes) return failure();
  const scripts = path === '/assets/ded-moroz-speech-worker.js' ? "'self' 'wasm-unsafe-eval'" : "'self'";
  return new Response(request.method === 'HEAD' ? null : bytes, {
    headers: {
      'Content-Type': types[ext],
      'Cache-Control': path.startsWith('/assets/') && ext !== 'js' ? 'public, max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; style-src 'self'; script-src " + scripts + "; worker-src 'self'; connect-src 'self'; media-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://chatgpt.com https://*.chatgpt.com",
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    },
  });
}

export function pathFor(request) {
  try {
    const path = decodeURIComponent(new URL(request.url).pathname);
    if (path === '/') return '/index.html';
    if (path.startsWith('/api/')) return path;
    return /^\/(?:(?:assets|speech)\/)?[\p{L}\p{N}_.-]+$/u.test(path) && !path.includes('..') ? path : '';
  } catch {
    return '';
  }
}
