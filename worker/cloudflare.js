// An agent's own Cloudflare account: connect once, and their pages are published there.
// The refresh token is sealed with CF_TOKEN_SECRET and bound to the user; it is never returned or logged.
// Config: CF_CLIENT_ID, CF_SCOPES (vars); CF_CLIENT_SECRET, CF_TOKEN_SECRET, SUPABASE_SERVICE_ROLE_KEY (secrets).
import { seal, open } from './agent.js';
import { db, json, signedIn } from './common.js';

const AUTH = 'https://dash.cloudflare.com/oauth2/';
const API = 'https://api.cloudflare.com/client/v4';

const on = (env) => !!(env.CF_CLIENT_ID && env.CF_CLIENT_SECRET && env.CF_SCOPES && env.CF_TOKEN_SECRET?.length >= 32 && env.SUPABASE_SERVICE_ROLE_KEY);
const utf8 = (s) => new TextEncoder().encode(s);
const sha256 = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(s)));
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const mine = (id) => `user_id=eq.${encodeURIComponent(id)}`;

const oauth = (env, f, path, form) => f(AUTH + path, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: env.CF_CLIENT_ID, client_secret: env.CF_CLIENT_SECRET, ...form }).toString(),
});

const connection = async (env, f, id) => (await db(env, f, `cf_connections?${mine(id)}&select=*`))[0] ?? null;
const change = (env, f, id, patch) =>
  db(env, f, `cf_connections?${mine(id)}`, { method: 'PATCH', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) });
const address = (c) => (c?.published && c.subdomain ? `https://genielist-site.${c.subdomain}.workers.dev` : null);

async function start(url, env, f, user) {
  const state = random();
  const verifier = random();
  await db(env, f, `cf_states?${mine(user.id)}`, { method: 'DELETE' });
  await db(env, f, 'cf_states', { method: 'POST', body: JSON.stringify({ state, user_id: user.id, verifier }) });
  const to = new URL(AUTH + 'auth');
  to.search = new URLSearchParams({
    response_type: 'code', client_id: env.CF_CLIENT_ID, redirect_uri: url.origin + '/api/cf/callback',
    scope: env.CF_SCOPES + ' offline_access', state, code_challenge: b64url(await sha256(verifier)), code_challenge_method: 'S256',
  });
  return json({ url: to.href }, 200, { 'set-cookie': `gl_cf=${hex(await sha256(state))}; HttpOnly; Secure; SameSite=Lax; Path=/api/cf; Max-Age=600` });
}

// Cloudflare sends the person back here. The cookie proves it is the browser that started, so a connect link sent
// to someone else cannot tie their account to the sender's.
async function callback(request, url, env, f) {
  const back = (how) => new Response(null, { status: 302, headers: { location: '/?cf=' + how, 'cache-control': 'no-store' } });
  const state = url.searchParams.get('state') || '';
  const code = url.searchParams.get('code') || '';
  const cookie = /(?:^|;\s*)gl_cf=([a-f0-9]{64})/.exec(request.headers.get('cookie') || '')?.[1];
  if (!state || !code || cookie !== hex(await sha256(state))) return back('failed');
  const [asked] = await db(env, f, `cf_states?state=eq.${encodeURIComponent(state)}`, { method: 'DELETE', headers: { prefer: 'return=representation' } });
  if (!asked || Date.now() - Date.parse(asked.created_at) > 10 * 60_000) return back('failed');

  const r = await oauth(env, f, 'token', { grant_type: 'authorization_code', code, redirect_uri: url.origin + '/api/cf/callback', code_verifier: asked.verifier });
  const tokens = r.ok ? await r.json() : null;
  if (!tokens?.refresh_token) return back('failed');
  const found = await f(API + '/accounts', { headers: { authorization: 'Bearer ' + tokens.access_token } });
  const account = found.ok ? (await found.json()).result?.[0] : null;
  if (!account) return back('failed');

  const old = await connection(env, f, asked.user_id);
  const same = old?.account_id === account.id;
  await db(env, f, 'cf_connections?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      user_id: asked.user_id, account_id: account.id, account_name: String(account.name || '').slice(0, 120),
      refresh_token: await seal(env.CF_TOKEN_SECRET, asked.user_id, tokens.refresh_token),
      updated_at: new Date().toISOString(),
      // a different account has nothing of ours in it yet
      ...(same ? {} : { subdomain: null, published: false, photos: {} }),
    }),
  });
  return back('connected');
}

// The row stays, without the token, so a later connect still knows the site in that account is ours.
async function disconnect(env, f, user) {
  const c = await connection(env, f, user.id);
  if (c?.refresh_token) {
    try {
      await oauth(env, f, 'revoke', { token: await open(env.CF_TOKEN_SECRET, user.id, c.refresh_token) });
    } catch { /* forgotten here either way */ }
    await change(env, f, user.id, { refresh_token: null });
  }
  return json({ connected: false });
}

export async function cloudflare(request, env, f = fetch) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/cf/')) return null;
  const route = `${request.method} ${url.pathname.slice('/api/cf/'.length)}`;
  try {
    if (!on(env)) return route === 'GET status' ? json({ on: false }) : json({ error: 'Hosting on your own Cloudflare is not switched on yet.' }, 503);
    if (route === 'GET callback') return await callback(request, url, env, f);
    const user = await signedIn(request, env, f);
    if (!user) return json({ error: 'Please sign in.' }, 401);
    if (route === 'GET status') {
      const c = await connection(env, f, user.id);
      return json({ on: true, connected: !!c?.refresh_token, account: c?.account_name ?? null, url: address(c) });
    }
    if (route === 'POST start') return await start(url, env, f, user);
    if (route === 'POST disconnect') return await disconnect(env, f, user);
    return json({ error: 'Not found.' }, 404);
  } catch (e) {
    console.error('cloudflare', route, e.message);
    return route === 'GET callback'
      ? new Response(null, { status: 302, headers: { location: '/?cf=failed' } })
      : json({ error: "That didn't work. Try again." }, 502);
  }
}
