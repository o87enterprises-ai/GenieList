// An agent's own Cloudflare account: connect once, and their pages are published there.
// The refresh token is sealed with CF_TOKEN_SECRET and bound to the user; it is never returned or logged.
// Config: CF_CLIENT_ID, CF_SCOPES (vars); CF_CLIENT_SECRET, CF_TOKEN_SECRET, SUPABASE_SERVICE_ROLE_KEY (secrets).
import { seal, open } from './agent.js';
import { db, json, signedIn } from './common.js';
import { SCRIPT, buildSite, deploy, photoIds } from './cfsite.js';

const AUTH = 'https://dash.cloudflare.com/oauth2/';
const API = 'https://api.cloudflare.com/client/v4';
const MAX_BODY = 25_000_000;
const PHOTO_ID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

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
const address = (c) => (c?.published && c.subdomain ? `https://${SCRIPT}.${c.subdomain}.workers.dev` : null);

class CfError extends Error {
  constructor(status, code) { super('Cloudflare ' + status + ' ' + code); this.status = status; this.code = code; }
}
const caller = (f, access) => async (path, init = {}) => {
  const r = await f(API + path, { ...init, headers: { authorization: 'Bearer ' + access, ...init.headers } });
  const body = await r.json().catch(() => null);
  if (!r.ok || !body?.success) throw new CfError(r.status, body?.errors?.[0]?.code ?? 0);
  return body.result;
};
const missing = (e) => e instanceof CfError && e.status === 404;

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

const reconnect = () => json({ reconnect: true, error: 'Connect your Cloudflare account again, then publish.' }, 409);

// A fresh access token. Cloudflare may hand out a new refresh token each time, so it is stored at once.
async function access(env, f, user, c) {
  const r = await oauth(env, f, 'token', { grant_type: 'refresh_token', refresh_token: await open(env.CF_TOKEN_SECRET, user.id, c.refresh_token) });
  if (r.status === 400 || r.status === 401) {
    await change(env, f, user.id, { refresh_token: null });
    return null;
  }
  if (!r.ok) throw new Error('token ' + r.status);
  const t = await r.json();
  if (t.refresh_token) await change(env, f, user.id, { refresh_token: await seal(env.CF_TOKEN_SECRET, user.id, t.refresh_token) });
  return t.access_token;
}

// Their free workers.dev name: the one they have, or one made from their account name.
async function subdomain(call, c, wanted) {
  const path = `/accounts/${c.account_id}/workers/subdomain`;
  if (!wanted) {
    try {
      const has = await call(path);
      if (has?.subdomain) return has.subdomain;
    } catch (e) {
      if (!missing(e)) throw e;
    }
  }
  const name = wanted || String(c.account_name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'genielist-' + c.user_id.slice(0, 8);
  try {
    await call(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subdomain: name }) });
  } catch (e) {
    if (e instanceof CfError && e.status === 409) return null;
    throw e;
  }
  return name;
}

const fromBase64 = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function publish(request, env, f, user) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: 'Those photos are too large to publish at once. Use smaller ones.' }, 413);
  let body;
  try { body = JSON.parse(raw) ?? {}; } catch { return json({ error: 'That could not be read.' }, 400); }
  const sent = {};
  for (const [id, data] of Object.entries(body.photos ?? {})) {
    let bytes = null;
    try { bytes = fromBase64(String(data)); } catch { /* not base64 */ }
    if (!PHOTO_ID.test(id) || !(bytes?.[0] === 0xff && bytes[1] === 0xd8)) return json({ error: 'A photo could not be read.' }, 400);
    sent[id] = bytes;
  }
  const wanted = body.subdomain === undefined ? '' : String(body.subdomain);
  if (wanted && !NAME.test(wanted)) return json({ needSubdomain: true, error: 'Use small letters, numbers and dashes only.' }, 400);

  const c = await connection(env, f, user.id);
  if (!c?.refresh_token) return reconnect();
  const wait = c.last_publish_at ? Math.ceil((Date.parse(c.last_publish_at) + 30_000 - Date.now()) / 1000) : 0;
  if (wait > 0) return json({ error: 'Just published. Wait half a minute and try again.', retryAfter: wait }, 429);

  const rows = await db(env, f, `sites?owner_id=eq.${encodeURIComponent(user.id)}&select=id,slug,look,palette,title,data&order=updated_at.desc`);
  const pages = rows.filter((p) => p.look !== 'showcase');
  const ids = photoIds(pages);
  const unknown = ids.filter((id) => !sent[id] && !c.photos?.[id]);
  if (unknown.length) return json({ missing: unknown }, 409);

  try {
    const token = await access(env, f, user, c);
    if (!token) return reconnect();
    const call = caller(f, token);
    if (!c.published) {
      // never write over something in their account that we did not put there
      let taken = true;
      try { await call(`/accounts/${c.account_id}/workers/scripts/${SCRIPT}/settings`); } catch (e) { if (!missing(e)) throw e; taken = false; }
      if (taken) return json({ error: `Your Cloudflare account already has a Worker named ${SCRIPT}. Rename or delete it there, then publish.` }, 409);
    }
    const name = await subdomain(call, c, wanted);
    if (!name) return json({ needSubdomain: true, error: 'That web address name is taken. Choose another.' }, 409);

    const asset = async (path) => {
      const r = await env.ASSETS.fetch(new URL(path.replace(/index\.html$/, '').replace(/\.html$/, ''), request.url));
      if (!r.ok) throw new Error('asset ' + path);
      return r.text();
    };
    const files = await buildSite({
      pages, asset, anonKey: env.SUPABASE_ANON_KEY, supabaseUrl: env.SUPABASE_URL,
      photos: Object.fromEntries(ids.filter((id) => sent[id]).map((id) => [id, sent[id]])),
    });
    const kept = Object.fromEntries(ids.filter((id) => !sent[id]).map((id) => [`/p/${id}.jpg`, c.photos[id]]));
    const done = await deploy(call, c.account_id, files, kept);
    if (done.missing) return json({ missing: done.missing }, 409);

    // ours from here on, whatever happens next
    const now = { ...c, subdomain: name, published: true };
    const photos = Object.fromEntries(ids.map((id) => [id, done.manifest[`/p/${id}.jpg`]]));
    await change(env, f, user.id, { published: true, subdomain: name, photos, last_publish_at: new Date().toISOString() });
    await call(`/accounts/${c.account_id}/workers/scripts/${SCRIPT}/subdomain`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true }) });
    const url = address(now);
    for (const p of pages) {
      await db(env, f, `sites?id=eq.${encodeURIComponent(p.id)}`, { method: 'PATCH', body: JSON.stringify({ external_url: `${url}/${p.slug}/` }) });
    }
    return json({ url });
  } catch (e) {
    if (e instanceof CfError && e.code === 10034) return json({ error: 'Cloudflare asks you to confirm your email address first. Open their email, then publish again.' }, 403);
    if (e instanceof CfError && e.status === 401) return reconnect();
    throw e;
  }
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
    if (route === 'POST publish') return await publish(request, env, f, user);
    return json({ error: 'Not found.' }, 404);
  } catch (e) {
    console.error('cloudflare', route, e.message);
    return route === 'GET callback'
      ? new Response(null, { status: 302, headers: { location: '/?cf=failed' } })
      : json({ error: "That didn't work. Try again." }, 502);
  }
}
