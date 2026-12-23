// Supabase and Cloudflare stood in for, for the connect and publish tests.
import { cloudflare } from '../../worker/cloudflare.js';

export const env = {
  SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  CF_CLIENT_ID: 'client', CF_CLIENT_SECRET: 'client-secret', CF_TOKEN_SECRET: 't'.repeat(32), CF_SCOPES: 'workers-scripts.write account-settings.read',
  ASSETS: { fetch: async (u) => new Response(new URL(u).pathname === '/hosted' ? '<title>{{title}}</title><script>window.PAGE={{page}}</script>' : 'file ' + new URL(u).pathname) },
};
export const ok = (result, status = 200) => Response.json({ success: true, result }, { status });
export const no = (status, code, message = 'no') => Response.json({ success: false, errors: [{ code, message }] }, { status });

export function world(over = {}) {
  const rows = { cf_states: [], cf_connections: [], sites: [] };
  const calls = [];
  const state = { subdomain: 'ann', script: false, seen: new Set(), refresh: 1, puts: [], revoked: [], ...over };

  const match = (u) => (row) => [...u.searchParams].every(([k, v]) => {
    if (k === 'or') return v.slice(1, -1).split(',').some((c) => {
      const [col, op] = c.split('.');
      const arg = c.slice(col.length + op.length + 2).replace(/"/g, '');
      return op === 'is' ? row[col] == null : row[col] != null && row[col] < arg;
    });
    return !v.startsWith('eq.') || String(row[k]) === v.slice(3);
  });
  async function table(u, init) {
    const name = u.pathname.split('/').pop();
    const hit = rows[name].filter(match(u));
    if (state.db?.(init.method || 'GET', name)) return new Response('no', { status: 500 });
    if (init.method === 'POST') {
      for (const sent of [JSON.parse(init.body)].flat()) {
        const key = name === 'sites' ? 'id' : 'user_id';
        const old = name !== 'cf_states' && rows[name].find((r) => r[key] === sent[key]);
        if (old) Object.assign(old, sent);
        else rows[name].push({ created_at: new Date().toISOString(), ...(name === 'cf_connections' ? { published: false, photos: {} } : {}), ...sent });
      }
      return new Response(null, { status: 201 });
    }
    if (init.method === 'PATCH') {
      hit.forEach((r) => Object.assign(r, JSON.parse(init.body)));
      return init.headers.prefer ? Response.json(hit) : new Response(null, { status: 204 });
    }
    if (init.method === 'DELETE') { rows[name] = rows[name].filter((r) => !hit.includes(r)); return Response.json(hit); }
    return Response.json(hit);
  }

  async function cf(u, init) {
    const method = init.method || 'GET';
    calls.push(method + ' ' + u.pathname);
    if (state.fail?.(method, u)) return state.fail(method, u);
    if (u.hostname === 'dash.cloudflare.com') {
      const form = new URLSearchParams(init.body);
      if (u.pathname === '/oauth2/revoke') { state.revoked.push(form.get('token')); return new Response('{}'); }
      if (state.dead) return Response.json({ error: state.dead === true ? 'invalid_grant' : state.dead }, { status: state.dead === true ? 400 : 401 });
      return Response.json({ access_token: 'access', refresh_token: 'refresh-' + state.refresh++ });
    }
    const p = u.pathname.replace('/client/v4', '');
    if (p === '/accounts') return ok(state.accounts ?? [{ id: 'acc', name: 'ann@example.com Account' }]);
    if (p === '/accounts/acc/workers/subdomain') {
      if (method === 'PUT') {
        const wanted = JSON.parse(init.body).subdomain;
        if (state.taken?.includes(wanted) || state.allTaken) return no(409, 10036, 'taken');
        state.subdomain = wanted;
        return ok({ subdomain: wanted });
      }
      return state.subdomain ? ok({ subdomain: state.subdomain }) : no(404, 10007);
    }
    if (p.endsWith('/settings')) return state.script ? ok({}) : no(404, 10007);
    if (p.endsWith('/assets-upload-session')) {
      const { manifest } = JSON.parse(init.body);
      state.manifest = manifest;
      const need = [...new Set(Object.values(manifest).map((m) => m.hash))].filter((h) => !state.seen.has(h));
      state.pending = need;
      return ok({ jwt: need.length ? 'upload' : 'done', buckets: need.length ? [need] : [] });
    }
    if (p === '/accounts/acc/workers/assets/upload') {
      for (const [hash] of init.body) state.seen.add(hash);
      return ok({ jwt: 'done' }, 201);
    }
    if (p === '/accounts/acc/workers/scripts/genielist-site') {
      state.script = true;
      state.puts.push({ path: p, metadata: JSON.parse(await init.body.get('metadata').text()) });
      return ok({});
    }
    if (p === '/accounts/acc/workers/scripts/genielist-site/subdomain') return ok({});
    return no(404, 0, 'unexpected ' + p);
  }

  const f = async (url, init = {}) => {
    const u = new URL(url);
    if (u.pathname === '/auth/v1/user') {
      const who = /^Bearer (user-\w)$/.exec(init.headers.authorization);
      return who ? Response.json({ id: who[1] }) : new Response('no', { status: 401 });
    }
    return u.hostname === 'db.test' ? table(u, init) : cf(u, init);
  };
  const call = async (path, { method = 'GET', body, user = 'user-a', cookie, envOver } = {}) => {
    const headers = {};
    if (user) headers.authorization = 'Bearer ' + user;
    if (cookie) headers.cookie = cookie;
    const r = await cloudflare(new Request('https://app.test/api/cf/' + path, { method, headers, body: body && JSON.stringify(body) }), { ...env, ...envOver }, f);
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* a redirect has no body */ }
    return { status: r.status, body: json, text, headers: r.headers };
  };
  const connect = async () => {
    const start = await call('start', { method: 'POST' });
    const s = new URL(start.body.url).searchParams.get('state');
    return call(`callback?code=abc&state=${s}`, { user: null, cookie: start.headers.get('set-cookie').split(';')[0] });
  };
  return { rows, calls, state, call, connect };
}
