const handler = createApi({
  hasAsset: (path) => Object.hasOwn(assets, path),
  readLocalCsv: async (file) => localSheets[file] ?? null,
});

function readAsset(path) {
  if (!Object.hasOwn(assets, path)) return null;
  const binary = atob(assets[path]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export default {
  async fetch(request, env) {
    const path = pathFor(request);
    if (!path) return failure();
    if (path.startsWith('/api/')) {
      const id = request.headers.get('oai-authenticated-user-id') || request.headers.get('CF-Connecting-IP') || 'direct';
      return handler(request, env, id);
    }
    if (path.startsWith('/speech/')) return speechAsset(request, path);
    return serveAsset(request, path, readAsset);
  },
};