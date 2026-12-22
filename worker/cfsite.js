// The static website an agent hosts themselves, and putting it into their account with Cloudflare's direct upload.
export const SCRIPT = 'genielist-site';

// GenieList's own design files the site needs, copied as they are.
const DESIGN = ['/palettes.js', '/sites/cutout.js', '/sites/lead.js',
  ...['director', 'editorial'].flatMap((d) => ['index.html', `${d}.css`, `${d}.js`].map((n) => `/sites/${d}/${n}`))];
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', jpg: 'image/jpeg' };

const utf8 = (s) => new TextEncoder().encode(s);
const ext = (path) => path.slice(path.lastIndexOf('.') + 1);
const file = (path, bytes) => ({ bytes: typeof bytes === 'string' ? utf8(bytes) : bytes, type: TYPES[ext(path)] });
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const photoIds = (pages) => [...new Set([...JSON.stringify(pages.map((p) => p.data)).matchAll(/"\/p\/([a-f0-9-]{36})\.jpg"/g)].map((m) => m[1]))];

// pages: newest first. photos: {id: bytes} for those sent this time. asset(path) reads GenieList's own built files.
export async function buildSite({ pages, photos, asset, anonKey, supabaseUrl }) {
  const files = new Map();
  const add = (path, bytes) => files.set(path, file(path, bytes));
  for (const path of DESIGN) add(path, await asset(path));
  const shell = await asset('/hosted.html');
  const viewer = (p) => shell
    .replace('{{title}}', () => escape(p.title))
    .replace('{{page}}', () => JSON.stringify({ slug: p.slug, look: p.look, palette: p.palette || '', title: p.title, api: supabaseUrl, key: anonKey }).replace(/</g, '\\u003c'));
  for (const p of pages) {
    add(`/${p.slug}/index.html`, viewer(p));
    // one-home pages are not hosted here yet, so there are none to list
    add(`/${p.slug}/data.json`, JSON.stringify({ ...p.data, listings: [] }));
  }
  add('/index.html', pages.length ? viewer(pages[0]) : '<!doctype html><meta charset="utf-8"><title>Nothing here</title><p>This page has been removed.</p>');
  for (const [id, bytes] of Object.entries(photos)) add(`/p/${id}.jpg`, bytes);
  return files;
}

async function hashOf(path, bytes) {
  const all = new Uint8Array(bytes.length + ext(path).length);
  all.set(bytes);
  all.set(utf8(ext(path)), bytes.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// call(path, init) asks the Cloudflare API and gives back `result`, or throws.
// kept: {path: {hash, size}} for files Cloudflare should already hold. Nothing is deployed if one of them is not there.
export async function deploy(call, account, files, kept = {}, beforePut = async () => {}) {
  const manifest = { ...kept };
  const byHash = new Map();
  for (const [path, f] of files) {
    const hash = await hashOf(path, f.bytes);
    manifest[path] = { hash, size: f.bytes.length };
    byHash.set(hash, f);
  }
  const base = `/accounts/${account}/workers`;
  const post = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const session = await call(`${base}/scripts/${SCRIPT}/assets-upload-session`, post({ manifest }));
  const wanted = session.buckets?.flat() ?? [];
  const lost = wanted.filter((h) => !byHash.has(h));
  if (lost.length) {
    return { missing: Object.entries(kept).filter(([, v]) => lost.includes(v.hash)).map(([path]) => path.slice(3, -4)) };
  }
  let done = session.jwt;
  for (const bucket of session.buckets ?? []) {
    const form = new FormData();
    for (const hash of bucket) form.append(hash, new Blob([base64(byHash.get(hash).bytes)], { type: byHash.get(hash).type }), hash);
    const r = await call(`${base}/assets/upload?base64=true`, { method: 'POST', headers: { authorization: 'Bearer ' + session.jwt }, body: form });
    if (r?.jwt) done = r.jwt;
  }
  if (session.buckets?.length && done === session.jwt) throw new Error('upload did not finish');
  await beforePut();
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({
    compatibility_date: '2026-06-01',
    assets: { jwt: done, config: { html_handling: 'auto-trailing-slash' } },
  })], { type: 'application/json' }));
  await call(`${base}/scripts/${SCRIPT}`, { method: 'PUT', body: form });
  return { manifest };
}
