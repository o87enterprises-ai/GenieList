// Client portals (0013): the agent manages their own clients; a client reaches one page by its secret link.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = (n) => readFileSync(new URL(`../migrations/${n}.sql`, import.meta.url), 'utf8');
const PRELUDE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

async function fresh() {
  const db = new PGlite();
  await db.exec(PRELUDE);
  for (const n of ['0001_init', '0002_app', '0008_leads', '0012_crm', '0013_portals']) await db.exec(sql(n));
  const user = async () => (await db.query('insert into auth.users default values returning id')).rows[0].id;
  const [ann, bob] = [await user(), await user()];
  const tour = async (owner, slug, status = 'published') => (await db.query(
    `insert into public.tours (owner_id, listing, listing_key, slug, status) values ($1, $2, $3, $3, $4) returning id`,
    [owner, JSON.stringify({ property: { address: slug + ' St' } }), slug, status])).rows[0].id;
  const oak = await tour(ann, 'oak'), draft = await tour(ann, 'wip', 'draft'), other = await tour(bob, 'elm');
  return { db, ann, bob, oak, ids: [oak, draft, other] };
}
async function as(db, role, uid, q, args) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(q, args)).rows; } finally { await db.exec('reset role'); }
}
const add = async (db, uid, kind, ids) => (await as(db, 'authenticated', uid,
  `insert into public.clients (kind, name, tour_ids) values ($1, 'Cy', $2) returning id, token`, [kind, ids]))[0];
const page = async (db, token) => (await as(db, 'anon', null, 'select public.public_portal($1) as p', [token]))[0].p;
const call = async (db, fn, ...args) => (await as(db, 'anon', null, `select public.${fn}(${args.map((_, i) => '$' + (i + 1))}) as ok`, args))[0].ok;

test('a seller sees only their agent\'s published homes, with views and inquiries', async () => {
  const { db, ann, ids } = await fresh();
  const c = await add(db, ann, 'seller', ids);
  await as(db, 'anon', null, `select public.public_visit('oak')`);
  await as(db, 'anon', null, `select public.public_lead('oak', 'Zed', 'z@x.com', 'hi')`);
  const p = await page(db, c.token);
  assert.deepEqual(p.tours, [{ title: 'oak St', slug: 'oak', views: 1, inquiries: 1 }]);
  assert.ok(!JSON.stringify(p).includes('z@x.com'));
});

test('a buyer never sees how many people looked at a home', async () => {
  const { db, ann, ids } = await fresh();
  const c = await add(db, ann, 'buyer', ids);
  assert.deepEqual((await page(db, c.token)).tours, [{ title: 'oak St', slug: 'oak' }]);
});

test('tables are private: other agents and visitors read nothing, and the link cannot be chosen', async () => {
  const { db, ann, bob } = await fresh();
  const c = await add(db, ann, 'seller', []);
  assert.ok(c.token.length >= 60);
  assert.deepEqual(await as(db, 'authenticated', bob, 'select * from public.clients'), []);
  await assert.rejects(as(db, 'anon', null, 'select * from public.clients'), /permission denied/);
  await assert.rejects(as(db, 'authenticated', ann, `update public.clients set token = 'x'`), /permission denied/);
  await assert.rejects(as(db, 'authenticated', ann, `insert into public.clients (kind, name, owner_id) values ('buyer', 'x', $1)`, [bob]), /row-level security|permission denied/);
  assert.equal(await page(db, 'nope'), null);
});

test('a client ticks items and answers only showings that exist; deleting the client kills the link', async () => {
  const { db, ann } = await fresh();
  const c = await add(db, ann, 'seller', []);
  await as(db, 'authenticated', ann, `update public.clients set showings = '[{"id":"s1","at":"2027-01-02T14:00"}]'`);
  assert.equal(await call(db, 'public_portal_tick', c.token, 'paint', true), true);
  assert.equal(await call(db, 'public_portal_tick', c.token, 'paint', true), true);
  assert.equal(await call(db, 'public_portal_tick', c.token, 'BAD KEY', true), false);
  assert.equal(await call(db, 'public_portal_answer', c.token, 's1', 'move'), true);
  assert.equal(await call(db, 'public_portal_answer', c.token, 's9', 'yes'), false);
  assert.equal(await call(db, 'public_portal_answer', c.token, 's1', 'maybe'), false);
  let p = await page(db, c.token);
  assert.deepEqual([p.done, p.answers], [['paint'], { s1: 'move' }]);
  await call(db, 'public_portal_tick', c.token, 'paint', false);
  assert.deepEqual((await page(db, c.token)).done, []);
  await as(db, 'authenticated', ann, 'delete from public.clients');
  assert.equal(await page(db, c.token), null);
});

test('messages go both ways; only the owner replies, and one lead is raised per unanswered run', async () => {
  const { db, ann, bob } = await fresh();
  const c = await add(db, ann, 'buyer', []);
  const reply = async (uid, text) => (await as(db, 'authenticated', uid, 'select public.portal_reply($1, $2) as ok', [c.id, text]))[0].ok;
  const leads = () => as(db, 'authenticated', ann, 'select source, name, reach from public.tour_leads');
  assert.equal(await call(db, 'public_portal_ask', c.token, 'Can we see it?'), true);
  assert.equal(await call(db, 'public_portal_ask', c.token, 'Saturday?'), true);
  assert.deepEqual(await leads(), [{ source: 'Buyer portal', name: 'Cy', reach: 'your client' }]);
  assert.equal(await reply(bob, 'not mine'), false);
  assert.equal(await reply(ann, 'Yes, 11.'), true);
  assert.deepEqual((await page(db, c.token)).messages.map((m) => [m.from, m.text]), [['client', 'Can we see it?'], ['client', 'Saturday?'], ['agent', 'Yes, 11.']]);
  await assert.rejects(as(db, 'authenticated', ann, `update public.clients set messages = '[]'`), /permission denied/);
  await assert.rejects(as(db, 'anon', null, `select public.portal_append($1, 'agent', 'fake')`, [c.id]), /permission denied/);
  await assert.rejects(as(db, 'anon', null, `select public.portal_reply($1, 'fake')`, [c.id]), /permission denied/);
});

test('a client can send thirty messages a day, and blanks are refused', async () => {
  const { db, ann } = await fresh();
  const c = await add(db, ann, 'buyer', []);
  assert.equal(await call(db, 'public_portal_ask', c.token, '  '), false);
  for (let i = 0; i < 30; i++) assert.equal(await call(db, 'public_portal_ask', c.token, 'm' + i), true);
  assert.equal(await call(db, 'public_portal_ask', c.token, 'again'), false);
});
