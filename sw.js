/* Serves the whole app from the phone. The site is only asked for a file that is not here yet. */
importScripts('vault.js');
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('message', e => { if (e.data === 'map') e.waitUntil(Vault.current(true).then(() => e.ports[0]?.postMessage('ok'))); });
const root = new URL(registration.scope).pathname;
const away = `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{font:18px/1.45 system-ui;margin:0;padding:40px 24px;background:#eef1ff;color:#1d2063}a{color:inherit;font-weight:700}</style><h1>Not on your phone yet</h1><p>This part has not been downloaded. Go online once, open the app and leave it open for a minute.</p><p><a href="${root}">Back to the start</a></p>`;
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.pathname.startsWith(root) || e.request.method !== 'GET') return;
  const p = decodeURIComponent(u.pathname.slice(root.length));
  if (/^(b\/|version\.json|sw\.js|__)/.test(p)) return;
  e.respondWith(serve(p, e.request));
});
async function serve(p, req) {
  const m = await Vault.current(); if (!m) return fetch(req);
  if (!p || p.endsWith('/')) p += 'index.html';
  let f = m.files[p];
  if (!f && m.files[p + '/index.html']) return Response.redirect(root + p + '/', 302);
  if (!f) { try { return await fetch(req); } catch { f = m.files['index.html']; if (req.mode !== 'navigate') return new Response('', { status: 404 }); return Response.redirect(root, 302); } }
  try { return await Vault.get(f); }
  catch { return req.mode === 'navigate' ? new Response(away, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response('', { status: 503 }); }
}
