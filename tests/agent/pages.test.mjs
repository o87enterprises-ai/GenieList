// The browser half of publishing (web/lib/pages.js): where photos go, and what is sent to the Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../web/lib/pages.js', import.meta.url), 'utf8');
const A = '11111111-2222-4333-8444-555555555555';
const B = '99999999-2222-4333-8444-555555555555';
const SITE = { id: 'id-1', look: 'director', slug: 'ann', title: 'Ann', palette: 'ember' };
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 1])]);

function world({ connected = true, paid = false, device = [A], replies = [], rows = [], prompt = () => null } = {}) {
  const log = { uploads: [], saved: [], published: [], deleted: [], waits: [] };
  const store = { gl_demo_agent: JSON.stringify({ name: 'Ann Lee', brokerage: 'Oak', phone: '555', line: 'Hi', towns: 'Elm', portraitRef: 'local:' + A }) };
  const c = {
    Blob, btoa, URL, encodeURIComponent, prompt, location: { origin: 'https://app.test' },
    setTimeout: (fn, ms) => { log.waits.push(ms); fn(); },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    GLLocal: {
      refs: (v) => [...new Set(JSON.stringify(v).match(/local:[a-f0-9-]+/g) || [])],
      map: (v, fn) => JSON.parse(JSON.stringify(v), (k, x) => (typeof x === 'string' ? fn(x) : x)),
      photo: async (ref) => (device.includes(ref.slice(6)) ? { blob: jpeg() } : undefined),
    },
    GL: {
      user: () => ({ id: 'user-a' }),
      token: async () => 'tok',
      upload: async (path) => { log.uploads.push(path); return 'https://store.test/' + path; },
      removeUpload: async () => {},
      rpc: async (fn) => (fn === 'can_publish_pages' ? paid : paid || connected),
      rest: async (path, o = {}) => {
        if (o.method === 'POST') { log.saved.push(o.body); return null; }
        if (o.method === 'DELETE') { log.deleted.push(path); return null; }
        return rows;
      },
    },
    fetch: async (url, o = {}) => {
      if (url === '/api/cf/status') return Response.json({ on: true, connected, account: 'Ann', url: null });
      log.published.push(JSON.parse(o.body));
      return replies.shift()?.() ?? Response.json({ url: 'https://genielist-site.ann.workers.dev' });
    },
  };
  c.window = c;
  vm.runInNewContext(source, c);
  return { log, pages: c.GLPages };
}

test('connected: nothing is uploaded to storage, the photos go with the publish', async () => {
  const w = world();
  const url = await w.pages.put(SITE);
  assert.equal(url, 'https://genielist-site.ann.workers.dev/ann/');
  assert.equal(w.log.uploads.length, 0);
  assert.equal(w.log.saved.length, 0);
  assert.equal(w.log.published[0].pages[0].data.agent.portrait, `/p/${A}.jpg`);
  assert.deepEqual(Object.keys(w.log.published[0].photos), [A]);
});

test('not connected: photos are stored as before and nothing is published out', async () => {
  const w = world({ connected: false, paid: true });
  assert.equal(await w.pages.put(SITE), undefined);
  assert.equal(w.log.uploads.length, 1);
  assert.equal(w.log.published.length, 0);
});

test('a photo the site still needs is sent on the second try', async () => {
  const w = world({ device: [A, B], replies: [() => Response.json({ missing: [B] }, { status: 409 })] });
  await w.pages.put(SITE);
  assert.ok(w.log.published[1].photos[B]);
});

test('a photo missing on this device names the page and publishes nothing', async () => {
  const w = world({ replies: [() => Response.json({ missing: [B] }, { status: 409 })], rows: [{ id: 'id-2', title: 'Ann · Editorial', data: { x: `/p/${B}.jpg` } }] });
  await assert.rejects(w.pages.put(SITE), /Ann · Editorial/);
  assert.equal(w.log.published.length, 1);
});

test('two pages changed at once are published once', async () => {
  const w = world();
  await w.pages.putAll([SITE, { ...SITE, id: 'id-2', slug: 'ann-2', look: 'editorial' }]);
  assert.equal(w.log.published.length, 1);
  assert.equal(w.log.published[0].pages.length, 2);
});

test('a failed publish leaves our copy alone', async () => {
  const w = world({ replies: [() => Response.json({ error: 'No luck.' }, { status: 502 })] });
  await assert.rejects(w.pages.put(SITE), /No luck/);
  assert.deepEqual([w.log.saved.length, w.log.deleted.length], [0, 0]);
});

test('a connected paid agent keeps a page on /s/ until they move it', async () => {
  const w = world({ paid: true });
  assert.equal(await w.pages.put({ ...SITE, online: true }), undefined);
  assert.equal(w.log.published.length, 0);
  assert.ok(await w.pages.put({ ...SITE, online: true, move: true }));
  assert.ok(await w.pages.put({ ...SITE, online: true, url: 'https://x.test/ann/' }));
  assert.equal(w.log.published.length, 2);
});

test('just published: it waits and tries again', async () => {
  const w = world({ replies: [() => Response.json({ error: 'wait', retryAfter: 7 }, { status: 429 })] });
  await w.pages.put(SITE);
  assert.deepEqual(w.log.waits, [7000]);
  assert.equal(w.log.published.length, 2);
});

test('a taken web name is asked for', async () => {
  const w = world({ prompt: () => 'ann-homes', replies: [() => Response.json({ needSubdomain: true, error: 'taken' }, { status: 409 })] });
  await w.pages.put(SITE);
  assert.equal(w.log.published[1].subdomain, 'ann-homes');
});

test('showcase on their own Cloudflare: free is told it is coming, paid stays hosted by us', async () => {
  const home = { ...SITE, look: 'showcase', home: { tour: 't', frontRef: 'local:' + A } };
  await assert.rejects(world().pages.put(home), /coming/i);
  const w = world({ paid: true, rows: [{ slug: 't', status: 'published', listing: {} }] });
  await w.pages.put(home);
  assert.equal(w.log.uploads.length, 1);
  assert.equal(w.log.published.length, 0);
});

test('only deleting a hosted page republishes the site', async () => {
  const other = world();
  await other.pages.drop('id-9', null, false);
  assert.equal(other.log.published.length, 0);
  const w = world();
  await w.pages.drop('id-1', null, true);
  assert.equal(w.log.deleted.length, 1);
  assert.equal(w.log.published.length, 1);
});
