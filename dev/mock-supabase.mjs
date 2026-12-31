// Stand-in for Supabase so the app can be clicked through on this machine. In memory, one user at a time is enough,
// and NOT a test of the real security rules: those are in db/ and run against Postgres.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const PORT = 8799;
const users = new Map(), tours = new Map(), files = new Map(), clients = new Map();
let freeUsed = false;
const tables = {}, table = (name) => (tables[name] ??= []);

const session = (u) => ({ access_token: u.id, refresh_token: u.id, expires_in: 3600, user: { id: u.id, email: u.email } });

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (status, body, type = 'application/json') => {
    res.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });
    res.end(type === 'application/json' ? JSON.stringify(body ?? null) : body);
  };
  if (req.method === 'OPTIONS') return send(204, null);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks);
  const body = () => JSON.parse(raw.toString() || '{}');
  const p = url.pathname;
  const uid = (req.headers.authorization || '').slice(7);

  if (p.startsWith('/samples/')) {
    const m = /^\/samples\/(listing-\d\d\.jpg)$/.exec(p);
    return m ? send(200, readFileSync(`samples/king-city/photos/${m[1]}`), 'image/jpeg') : send(404, {});
  }
  if (p === '/auth/v1/signup') {
    const b = body(), u = { id: randomUUID(), email: b.email, password: b.password };
    users.set(b.email, u);
    return send(200, session(u));
  }
  if (p === '/auth/v1/token') {
    const b = body(), u = [...users.values()].find((x) => x.id === b.refresh_token || (x.email === b.email && x.password === b.password));
    return u ? send(200, session(u)) : send(400, { error_description: 'Invalid login credentials' });
  }
  if (p.startsWith('/storage/v1/object/public/')) {
    const f = files.get(p.replace('/storage/v1/object/public/', ''));
    return f ? send(200, f, 'image/jpeg') : send(404, {});
  }
  if (p.startsWith('/storage/v1/object/')) {
    files.set(p.replace('/storage/v1/object/', ''), raw);
    return send(200, {});
  }
  if (p === '/rest/v1/rpc/public_tour') {
    const t = [...tours.values()].find((x) => x.slug === body().p_slug && x.status === 'published');
    return send(200, t ? t.listing : null);
  }
  if (p === '/rest/v1/rpc/consume_publish') {
    const t = tours.get(body().p_tour_id);
    if (!t) return send(404, { message: 'tour_not_found' });
    if (!t.slug && freeUsed) return send(200, { allowed: false, reason: 'payment_required' });
    freeUsed = true;
    t.slug ||= t.listing.property.address.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + t.id.slice(0, 6);
    t.status = 'published';
    return send(200, { allowed: true, slug: t.slug });
  }
  if (p === '/rest/v1/rpc/entitlement_status') return send(200, { free_use_available: !freeUsed, credits: 0, subscription: null });
  if (p === '/rest/v1/tours') {
    const id = url.searchParams.get('id')?.replace('eq.', '');
    if (req.method === 'POST') {
      const t = { id: randomUUID(), status: 'draft', slug: null, updated_at: new Date().toISOString(), ...body() };
      tours.set(t.id, t);
      return send(201, [t]);
    }
    const rows = [...tours.values()].filter((t) => t.owner_id === uid && (!id || t.id === id));
    if (req.method === 'DELETE') {
      rows.filter((t) => t.status === 'draft').forEach((t) => tours.delete(t.id));
      return send(204, null);
    }
    if (req.method === 'PATCH') {
      rows.forEach((t) => Object.assign(t, body(), { updated_at: new Date().toISOString() }));
      return send(204, null);
    }
    return send(200, rows);
  }
  if (p === '/rest/v1/clients') {
    const id = url.searchParams.get('id')?.replace('eq.', '');
    if (req.method === 'POST') {
      const c = { id: randomUUID(), owner_id: uid, token: (randomUUID() + randomUUID()).replace(/-/g, ''), done: [], answers: {}, messages: [], tour_ids: [], ...body() };
      clients.set(c.id, c);
      return send(201, [c]);
    }
    const rows = [...clients.values()].filter((c) => c.owner_id === uid && (!id || c.id === id));
    if (req.method === 'PATCH') { rows.forEach((c) => Object.assign(c, body())); return send(204, null); }
    if (req.method === 'DELETE') { rows.forEach((c) => clients.delete(c.id)); return send(204, null); }
    return send(200, rows);
  }
  if (p === '/rest/v1/rpc/portal_reply') {
    const b = body(), c = clients.get(b.p_id);
    if (!c || c.owner_id !== uid) return send(200, false);
    c.messages.push({ from: 'agent', text: b.p_text, at: new Date().toISOString() });
    return send(200, true);
  }
  if (p.startsWith('/rest/v1/rpc/public_portal')) {
    const b = body(), c = [...clients.values()].find((x) => x.token === b.p_token), fn = p.slice('/rest/v1/rpc/'.length);
    if (!c) return send(200, fn === 'public_portal' ? null : false);
    if (fn === 'public_portal_tick') c.done = c.done.filter((k) => k !== b.p_key).concat(b.p_on ? [b.p_key] : []);
    if (fn === 'public_portal_answer') c.answers[b.p_showing] = b.p_answer;
    if (fn === 'public_portal_ask') c.messages.push({ from: 'client', text: b.p_message, at: new Date().toISOString() });
    if (fn !== 'public_portal') return send(200, true);
    return send(200, { kind: c.kind, name: c.name, agent: c.agent_name, phone: c.agent_phone, stage: c.stage, note: c.note, links: c.links, showings: c.showings, done: c.done, answers: c.answers, messages: c.messages,
      tours: c.tour_ids.map((i) => tours.get(i)).filter((t) => t?.status === 'published').map((t) => ({ title: t.listing.property.address, slug: t.slug, ...(c.kind === 'seller' && { views: t.views || 0, inquiries: t.inquiries || 0 }) })) });
  }
  // the assistant and the web pages; every feature is allowed here, limits are tested in db/
  if (p === '/auth/v1/recover') return send(200, {});
  if (p === '/auth/v1/user' && req.method === 'PUT') { const u = [...users.values()].find((x) => x.id === uid); if (u) u.password = body().password; return u ? send(200, { id: u.id, email: u.email }) : send(401, {}); }
  if (p === '/auth/v1/user' && req.method === 'GET') { const u = [...users.values()].find((x) => x.id === uid); return u ? send(200, { id: u.id, email: u.email }) : send(401, {}); }
  if (p === '/auth/v1/user') return [...users.values()].some((u) => u.id === uid) ? send(200, { id: uid }) : send(401, {});
  if (p === '/rest/v1/rpc/use_feature') return send(200, { allowed: true });
  if (p === '/rest/v1/rpc/use_ai') return send(200, { allowed: true, id: 1 });
  if (p === '/rest/v1/ai_usage') return send(204, null);
  if (p === '/rest/v1/rpc/can_save_pages') return send(200, true);
  if (p === '/rest/v1/rpc/public_site') return send(200, table('sites').find((s) => s.slug === body().p_slug) ?? null);
  const name = /^\/rest\/v1\/(agent_keys|agent_looks|agent_log|sites)$/.exec(p)?.[1];
  if (name) {
    const key = name === 'sites' ? 'id' : 'user_id', want = url.searchParams.get(key)?.replace('eq.', '');
    const rows = table(name).filter((r) => !want || r[key] === want);
    if (req.method === 'GET') return send(200, rows);
    if (req.method === 'POST') { const row = body(); tables[name] = table(name).filter((r) => name === 'agent_log' || r[key] !== row[key]).concat(row); return send(201, null); }
    if (req.method === 'DELETE') { tables[name] = table(name).filter((r) => !rows.includes(r)); return send(204, null); }
  }
  send(404, { message: 'not in the mock: ' + p });
}).listen(PORT, '127.0.0.1', () => console.log('mock supabase on http://127.0.0.1:' + PORT));
