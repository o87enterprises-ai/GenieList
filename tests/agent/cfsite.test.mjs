// Publishing an agent's pages into their own Cloudflare account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, no } from './cf-world.mjs';

const PHOTO = '11111111-2222-4333-8444-555555555555';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const page = (slug, look = 'director', data = {}) =>
  ({ id: 'id-' + slug, owner_id: 'user-a', slug, look, palette: 'ember', title: 'Ann ' + slug, data: { agent: { name: 'Ann', portrait: `/p/${PHOTO}.jpg` }, listings: [], ...data } });

async function ready(over) {
  const w = world(over);
  await w.connect();
  w.rows.sites.push(page('ann'));
  w.publish = (body = { photos: { [PHOTO]: jpeg } }) => w.call('publish', { method: 'POST', body });
  w.again = (body) => { w.rows.cf_connections[0].last_publish_at = null; return w.publish(body); };
  return w;
}

test('a publish deploys the whole site and says where it is', async () => {
  const w = await ready();
  const r = await w.publish();
  assert.deepEqual(r.body, { url: 'https://genielist-site.ann.workers.dev' });
  for (const p of ['/index.html', '/ann/index.html', '/ann/data.json', `/p/${PHOTO}.jpg`, '/palettes.js', '/sites/lead.js', '/sites/cutout.js',
    '/sites/director/index.html', '/sites/director/director.js', '/sites/editorial/editorial.css']) assert.ok(w.state.manifest[p], p);
  assert.match(w.state.manifest['/index.html'].hash, /^[a-f0-9]{32}$/);
  assert.equal(w.state.puts[0].metadata.assets.jwt, 'done');
  assert.equal(w.rows.sites[0].external_url, 'https://genielist-site.ann.workers.dev/ann/');
  assert.equal(w.rows.cf_connections[0].published, true);
});

test('the manifest lists every file each time, photos remembered', async () => {
  const w = await ready();
  await w.publish();
  const first = Object.keys(w.state.manifest).sort();
  assert.equal((await w.again({ photos: {} })).status, 200);
  assert.deepEqual(Object.keys(w.state.manifest).sort(), first);
});

test('a photo never sent is asked for by id, and nothing is deployed', async () => {
  const w = await ready();
  const r = await w.publish({ photos: {} });
  assert.deepEqual([r.status, r.body.missing], [409, [PHOTO]]);
  assert.equal(w.state.puts.length, 0);
});

test('a remembered photo that Cloudflare dropped is asked for again', async () => {
  const w = await ready();
  await w.publish();
  w.state.seen.clear();
  const r = await w.again({ photos: {} });
  assert.deepEqual(r.body.missing, [PHOTO]);
  assert.equal(w.state.puts.length, 1);
});

test('showcase pages stay with us, and a hosted page lists no homes yet', async () => {
  const w = await ready();
  w.rows.sites.push(page('12-oak', 'showcase'));
  await w.publish();
  assert.ok(!w.state.manifest['/12-oak/index.html']);
  assert.equal(w.rows.sites[1].external_url, undefined);
});

test('only genielist-site is ever written', async () => {
  const w = await ready();
  await w.publish();
  const scripts = w.calls.filter((c) => c.includes('/workers/scripts/'));
  assert.ok(scripts.length);
  assert.ok(scripts.every((c) => c.includes('/workers/scripts/genielist-site')), scripts.join());
});

test('a genielist-site we did not make is refused', async () => {
  const w = await ready({ script: true });
  const r = await w.publish();
  assert.equal(r.status, 409);
  assert.match(r.body.error, /genielist-site/);
  assert.equal(w.state.puts.length, 0);
  assert.equal(w.rows.cf_connections[0].published, false);
});

test('a failed upload deploys nothing', async () => {
  const w = await ready({ fail: (m, u) => (u.pathname.endsWith('/assets/upload') ? no(500, 1) : null) });
  assert.equal((await w.publish()).status, 502);
  assert.equal(w.state.puts.length, 0);
  assert.equal(w.rows.sites[0].external_url, undefined);
});

test('access removed at Cloudflare drops the connection and says connect again', async () => {
  const w = await ready({ dead: false });
  w.state.dead = true;
  const r = await w.publish();
  assert.deepEqual([r.status, r.body.reconnect], [409, true]);
  assert.equal(w.rows.cf_connections[0].refresh_token, null);
});

test('the rotated token is stored even when the publish then fails', async () => {
  const w = await ready({ fail: (m, u) => (u.pathname.endsWith('/assets-upload-session') ? no(500, 1) : null) });
  const before = w.rows.cf_connections[0].refresh_token;
  await w.publish();
  assert.notEqual(w.rows.cf_connections[0].refresh_token, before);
});

test('a missing workers.dev name is made, or asked for when taken', async () => {
  const made = await ready({ subdomain: null });
  assert.equal((await made.publish()).body.url, 'https://genielist-site.ann-lee.workers.dev');
  const w = await ready({ subdomain: null, taken: ['ann-lee'] });
  const r = await w.publish();
  assert.deepEqual([r.status, r.body.needSubdomain], [409, true]);
  assert.equal((await w.publish({ photos: { [PHOTO]: jpeg }, subdomain: 'Bad Name!' })).status, 400);
  assert.equal((await w.publish({ photos: { [PHOTO]: jpeg }, subdomain: 'ann-homes' })).body.url, 'https://genielist-site.ann-homes.workers.dev');
});

test('an unverified email is said plainly', async () => {
  const w = await ready({ fail: (m, u) => (u.pathname.endsWith('/assets-upload-session') ? no(403, 10034) : null) });
  assert.match((await w.publish()).body.error, /confirm your email/i);
});

test('a second publish within 30 seconds is refused', async () => {
  const w = await ready();
  await w.publish();
  const r = await w.publish();
  assert.equal(r.status, 429);
  assert.ok(r.body.retryAfter > 0 && r.body.retryAfter <= 30);
});

test('odd photo ids and files that are not pictures are refused', async () => {
  const w = await ready();
  assert.equal((await w.publish({ photos: { '../../index.html': jpeg } })).status, 400);
  assert.equal((await w.publish({ photos: { [PHOTO]: Buffer.from('<script>').toString('base64') } })).status, 400);
  assert.equal(w.state.puts.length, 0);
});

test('with no pages left the site says so', async () => {
  const w = await ready();
  w.rows.sites.length = 0;
  assert.equal((await w.publish({ photos: {} })).status, 200);
  assert.ok(w.state.manifest['/index.html']);
});

test('publishing without a connection asks for one', async () => {
  const w = world();
  const r = await w.call('publish', { method: 'POST', body: { photos: {} } });
  assert.deepEqual([r.status, r.body.reconnect], [409, true]);
});
