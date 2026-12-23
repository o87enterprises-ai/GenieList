// Every change the app can make needs an action or a written exclusion (web/agent/actions.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ACTIONS, EXCLUDED } from '../../web/agent/actions.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
// the agent's own files, and the two libraries that only define what the screens call
// contact.js runs on the public tour page: what a visitor does there is not the account holder's action
// (the Worker's own database writes are not things a person does: only its addresses count)
// page.html and hosted.html are what visitors see; lib/pages.js is the plumbing behind create_site, make_site, update_site and delete_site
const SKIP = /^web\/(agent\/|(page|hosted)\.html|lib\/(api|local|contact|pages)\.js)/;
const files = ['web', 'editor', 'worker'].flatMap((dir) => readdirSync(root + dir, { recursive: true })
  .map((f) => `${dir}/${String(f).replaceAll('\\', '/')}`))
  .filter((f) => /\.(js|html)$/.test(f) && !f.endsWith('.test.mjs') && !SKIP.test(f));

export function changes(source) {
  const found = new Set();
  const all = (re, name) => { for (const m of source.matchAll(re)) found.add(name(m)); };
  all(/\brpc\('(\w+)'/g, (m) => `rpc:${m[1]}`);
  all(/method: '(POST|PATCH|PUT|DELETE)'[^\n]*/g, (m) => {
    const line = source.slice(source.lastIndexOf('\n', m.index) + 1, m.index + m[0].length);
    const route = /fetch\('(\/api\/[\w/]+)'/.exec(line);
    if (route) return `${m[1].toLowerCase()}:${route[1]}`;
    if (line.includes("'/api/interpreter'")) return 'post:overpass';
    return /tours|tourRow/.test(line) ? `rest:${m[1]} tours` : `unknown:${line.trim()}`;
  });
  all(/post && url\.pathname === '([^']+)'/g, (m) => `post:${m[1]}`);
  all(/localStorage\.setItem\(\s*('[^']+'|\w+)/g, (m) => {
    const key = m[1].startsWith("'") ? m[1].slice(1, -1) : new RegExp(`\\b${m[1]} = '([^']+)'`).exec(source)?.[1];
    return `ls:${key ?? m[1]}`;
  });
  all(/\bGL\.(signIn|signUp|signOut)\b/g, (m) => `auth:${m[1]}`);
  all(/\bGL\.removeLead\(/g, () => 'ls:gl_demo_leads');
  all(/\bGL\.upload\(/g, () => 'storage:upload');
  all(/\bGLUse\('(\w+)'/g, (m) => `use:${m[1]}`);
  all(/\bGLLocal\.(put|putPhoto|remove|restore)\(/g, (m) => `idb:${m[1]}`);
  return [...found];
}

const ofFile = (f) => changes(readFileSync(root + f, 'utf8')).filter((c) => !f.startsWith('worker/') || c.startsWith('post:/'));
const covered = new Set([...ACTIONS.flatMap((a) => a.covers), ...Object.keys(EXCLUDED)]);
// Stripe calls this, not the person
covered.add('post:/api/stripe');

test('the scan sees changes', () => {
  assert.deepEqual(changes("GL.rpc('use_feature', {})"), ['rpc:use_feature']);
  assert.deepEqual(changes("var K = 'a_key'; localStorage.setItem(K, 1)"), ['ls:a_key']);
  assert.deepEqual(changes("fetch('/api/thing', { method: 'DELETE' })"), ['delete:/api/thing']);
});

test('every change in the app has an action or a written exclusion', () => {
  const missing = files.flatMap((f) => ofFile(f).filter((c) => !covered.has(c)).map((c) => `${f}: ${c}`));
  assert.deepEqual(missing, []);
});

test('each exclusion says why', () => {
  for (const [what, why] of Object.entries(EXCLUDED)) assert.ok(why.length > 5, what);
});
