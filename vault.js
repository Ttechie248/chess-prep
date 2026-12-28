/* The app's files travel in locked pieces (AES-GCM, compressed) and are opened on the phone with the code.
   Runs both in pages and in the service worker. Everything opened is kept in two caches:
   META holds the code and the list of files in use, FILES the opened files, one per content. */
const Vault = (() => {
  const META = 'prep-meta', FILES = 'prep-files';
  const base = new URL('./', self.registration ? self.registration.scope : self.document.baseURI).href;
  const at = n => base + '__' + n;
  const enc = new TextEncoder();
  const meta = () => caches.open(META), files = () => caches.open(FILES);
  const clean = s => String(s || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  let key = null, map = null;

  async function read(n) { const r = await (await meta()).match(at(n)); return r ? r.text() : null; }
  async function write(n, text) { await (await meta()).put(at(n), new Response(text)); }
  async function open(code) { return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode('prep|' + clean(code))), 'AES-GCM', false, ['decrypt']); }
  async function getKey() { if (!key) { const c = await read('code'); if (c) key = await open(c); } return key; }

  async function piece(name, k) {
    const r = await fetch(base + 'b/' + name); if (!r.ok) throw Error('download ' + r.status);
    const buf = await r.arrayBuffer();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, k || await getKey(), buf.slice(12));
    return new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  const manifest = async (name, k) => JSON.parse(new TextDecoder().decode(await piece(name, k)));

  async function current(fresh) { if (!map || fresh) { const t = await read('map'); map = t ? JSON.parse(t) : null; } return map; }
  async function use(m) { map = m; await write('map', JSON.stringify(m)); }
  const spot = f => base + '_f/' + f.b;
  async function has(f) { return !!(await (await files()).match(spot(f))); }
  /* One file: from the phone, or downloaded, opened and kept. */
  async function get(f) {
    const box = await files(), hit = await box.match(spot(f)); if (hit) return hit;
    const body = await piece(f.b), res = () => new Response(body, { headers: { 'content-type': f.t, 'content-length': String(body.byteLength) } });
    await box.put(spot(f), res()); return res();
  }
  /* Downloads what is missing, small first. tell(done, all) in bytes as they travel. */
  async function fill(m, groups, tell = () => {}) {
    const want = [], seen = new Set();
    for (const f of Object.values(m.files)) if (groups.includes(f.g) && !seen.has(f.b)) { seen.add(f.b); if (!await has(f)) want.push(f); }
    want.sort((a, b) => a.s - b.s);
    const all = want.reduce((n, f) => n + f.s, 0); let done = 0, i = 0; tell(0, all);
    const run = async () => { while (i < want.length) { const f = want[i++]; for (let t = 0; ; t++) { try { await get(f); break; } catch (e) { if (t > 2) throw e; await new Promise(r => setTimeout(r, 800 * (t + 1))); } } done += f.s; tell(done, all); } };
    await Promise.all([run(), run(), run()]);
    return want.length;
  }
  async function tidy(m) {
    const keep = new Set(Object.values(m.files).map(spot)), box = await files();
    for (const r of await box.keys()) if (!keep.has(r.url)) await box.delete(r);
  }
  const latest = async () => { const r = await fetch(base + 'version.json?' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw Error('version ' + r.status); return r.json(); };
  return { base, clean, read, write, open, manifest, current, use, has, get, fill, tidy, latest, setKey: k => { key = k; } };
})();
