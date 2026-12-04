'use strict';
// ---- Stack & Dash: web hosting entry point ----
// The GoDaddy Node.js Hosting app behind the game's itywebsites.com address (same set-up as the other ITY games).
// It serves the game's files (Node's own http/fs/path) and runs the online rooms on /online (online-server.js, needs `ws`).
//
//   npm start          (or: node server.js [port])
//
// Only the files players need are served (index.html, style.css, manifest, src/, assets/, icon/);
// tools/, README.md, .git and the rest of the repo stay private.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { attachOnline } = require('./online-server');

const PORT = Number(process.argv[2] || process.env.PORT || 8080);       // GoDaddy injects PORT
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const PUBLIC_FILES = new Set(['index.html', 'style.css', 'manifest.webmanifest']);
const PUBLIC_DIRS = ['src', 'assets', 'icon'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

// ---- cache policy ----
// index.html, style.css and the code must revalidate on every load, or a redeploy never reaches players who
// already opened the game (index.html bumps ?v= on style.css and boot.js, and boot.js passes it on to the
// other scripts). Models, icons and sounds change rarely and are big, so they get a day.
function cacheFor(ext) {
  if (ext === '.html' || ext === '.js' || ext === '.css' || ext === '.webmanifest' || ext === '.json') return 'no-cache';
  return 'public, max-age=86400';
}

function isPublic(rel) {
  if (PUBLIC_FILES.has(rel)) return true;
  return PUBLIC_DIRS.some(d => rel.startsWith(d + '/'));
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end('Bad request'); return; }
  if (urlPath === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end('ok'); return; }
  if (urlPath.endsWith('/')) urlPath += 'index.html';
  const rel = path.posix.normalize(urlPath).replace(/^\/+/, '');
  const file = path.join(ROOT, rel);
  if (rel.includes('..') || !file.startsWith(ROOT + path.sep) || !isPublic(rel)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    const ext = path.extname(file).toLowerCase();
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cacheFor(ext),
      'ETag': etag,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
    headers['Content-Length'] = st.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
});

attachOnline(server);                                                    // 🌐 online rooms: ws(s)://<this host>/online

server.listen(PORT, HOST, () => console.log(`Stack & Dash on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));
