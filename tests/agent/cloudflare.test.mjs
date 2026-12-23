// Connecting an agent's own Cloudflare account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './cf-world.mjs';

const cookieOf = (r) => r.headers.get('set-cookie').split(';')[0];
const stateOf = (r) => new URL(r.body.url).searchParams.get('state');

test('start needs a signed-in user', async () => {
  const w = world();
  assert.equal((await w.call('start', { method: 'POST', user: null })).status, 401);
  assert.equal(w.rows.cf_states.length, 0);
});

test('start sends them to Cloudflare with PKCE, and marks their browser', async () => {
  const w = world();
  const r = await w.call('start', { method: 'POST' });
  const u = new URL(r.body.url);
  assert.equal(u.origin + u.pathname, 'https://dash.cloudflare.com/oauth2/auth');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://app.test/api/cf/callback');
  assert.match(u.searchParams.get('scope'), /offline_access/);
  assert.match(r.headers.get('set-cookie'), /^gl_cf=[a-f0-9]{64}; HttpOnly; Secure; SameSite=Lax; Path=\/api\/cf; Max-Age=600$/);
});

test('a callback without the matching cookie stores nothing', async () => {
  const w = world();
  const start = await w.call('start', { method: 'POST' });
  for (const cookie of [undefined, 'gl_cf=' + 'a'.repeat(64)]) {
    const r = await w.call(`callback?code=abc&state=${stateOf(start)}`, { user: null, cookie });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), '/?cf=failed');
  }
  assert.equal(w.rows.cf_connections.length, 0);
  assert.equal(w.calls.length, 0);
});

test('a state works once, and not after 10 minutes', async () => {
  const w = world();
  const start = await w.call('start', { method: 'POST' });
  const path = `callback?code=abc&state=${stateOf(start)}`;
  assert.equal((await w.call(path, { user: null, cookie: cookieOf(start) })).headers.get('location'), '/?cf=connected');
  assert.equal((await w.call(path, { user: null, cookie: cookieOf(start) })).headers.get('location'), '/?cf=failed');
  const late = await w.call('start', { method: 'POST' });
  w.rows.cf_states[0].created_at = new Date(Date.now() - 11 * 60_000).toISOString();
  assert.equal((await w.call(`callback?code=abc&state=${stateOf(late)}`, { user: null, cookie: cookieOf(late) })).headers.get('location'), '/?cf=failed');
});

test('the stored token is sealed and never in a response', async () => {
  const w = world();
  const done = await w.connect();
  assert.equal(w.rows.cf_connections[0].user_id, 'user-a');
  assert.doesNotMatch(w.rows.cf_connections[0].refresh_token, /refresh-/);
  const status = await w.call('status');
  assert.deepEqual(status.body, { on: true, connected: true, account: 'ann@example.com Account', url: null });
  assert.doesNotMatch(done.text + status.text, /refresh-|access|client-secret/);
});

test('disconnect revokes and drops the token', async () => {
  const w = world();
  await w.connect();
  assert.equal((await w.call('disconnect', { method: 'POST' })).status, 200);
  assert.deepEqual(w.state.revoked, ['refresh-1']);
  assert.equal(w.rows.cf_connections[0].refresh_token, null);
  assert.equal((await w.call('status')).body.connected, false);
});

test('the feature is off when a secret is missing', async () => {
  const w = world();
  const envOver = { CF_CLIENT_SECRET: '' };
  assert.deepEqual((await w.call('status', { envOver })).body, { on: false });
  assert.equal((await w.call('start', { method: 'POST', envOver })).status, 503);
});

test('a sign-in with more than one account is not guessed at', async () => {
  const w = world({ accounts: [{ id: 'acc', name: 'Me' }, { id: 'brokerage', name: 'Work' }] });
  const r = await w.connect();
  assert.equal(r.headers.get('location'), '/?cf=many');
  assert.equal(w.rows.cf_connections.length, 0);
});
