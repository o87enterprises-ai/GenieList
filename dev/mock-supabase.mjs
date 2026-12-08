// Stand-in for Supabase so the app can be clicked through on this machine. In memory, one user at a time is enough,
// and NOT a test of the real security rules: those are in db/ and run against Postgres.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const PORT = 8799;
const users = new Map(), tours = new Map(), files = new Map();
let freeUsed = false;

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
  send(404, { message: 'not in the mock: ' + p });
}).listen(PORT, '127.0.0.1', () => console.log('mock supabase on http://127.0.0.1:' + PORT));
