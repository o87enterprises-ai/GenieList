// Public web pages (0009): anyone may read a page by its link, only the owner may change it.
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
  for (const n of ['0001_init', '0002_app', '0005_admins', '0006_limits', '0008_leads', '0009_sites']) await db.exec(sql(n));
  const user = async () => (await db.query('insert into auth.users default values returning id')).rows[0].id;
  const [ann, bob] = [await user(), await user()];
  for (const u of [ann, bob]) await db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'pro', 'active')`, [u]);
  return { db, ann, bob, free: await user() };
}
async function as(db, role, uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const add = (db, uid, slug, look, id = crypto.randomUUID()) => as(db, 'authenticated', uid, () => db.query(
  'insert into public.sites (id, slug, look, palette, title, data) values ($1,$2,$3,$4,$5,$6)', [id, slug, look, 'ember', slug, JSON.stringify({ about: 'x' })]));
const anon = (db, q, args) => as(db, 'anon', null, async () => (await db.query(q, args)).rows[0]);

test('a visitor reads one page by its link, and an agent page lists their home pages', async () => {
  const { db, ann, bob } = await fresh();
  await add(db, ann, 'ann', 'director');
  await add(db, ann, '12-oak', 'showcase');
  await add(db, bob, '9-elm', 'showcase');
  const page = (await anon(db, 'select public.public_site($1) as p', ['ann'])).p;
  assert.equal(page.look, 'director');
  assert.deepEqual(page.data.listings, [{ data: '/api/s/12-oak/data', page: '/s/12-oak' }]);
  assert.equal((await anon(db, 'select public.public_site($1) as p', ['nobody'])).p, null);
});

test('nobody can read the table or change another agent page', async () => {
  const { db, ann, bob } = await fresh();
  await add(db, ann, 'ann', 'director');
  await assert.rejects(anon(db, 'select * from public.sites'));
  await as(db, 'authenticated', bob, () => db.query(`update public.sites set title = 'stolen'`));
  await as(db, 'authenticated', bob, () => db.query('delete from public.sites'));
  assert.equal((await db.query('select title from public.sites')).rows[0].title, 'ann');
  await assert.rejects(add(db, bob, 'ann', 'director')); // the link is taken
});

test('messages and visits from a page reach its owner only', async () => {
  const { db, ann, bob } = await fresh();
  await add(db, ann, 'ann', 'director');
  assert.equal((await anon(db, 'select public.public_lead($1,$2,$3,$4) as ok', ['ann', 'Cy', 'cy@example.com', 'Hi'])).ok, true);
  await anon(db, 'select public.public_site_visit($1)', ['ann']);
  const seen = (uid, t) => as(db, 'authenticated', uid, async () => (await db.query(`select source from public.${t}`)).rows.length);
  assert.equal(await seen(ann, 'tour_leads'), 1);
  assert.equal(await seen(bob, 'tour_leads'), 0);
  assert.equal(await seen(ann, 'site_visits'), 1);
  assert.equal(await seen(bob, 'site_visits'), 0);
});

test('web pages are for paid accounts only, and go offline when the plan ends', async () => {
  const { db, ann, free } = await fresh();
  await assert.rejects(add(db, free, 'free', 'director'));
  await add(db, ann, 'ann', 'director');
  await db.query(`update public.subscriptions set status = 'canceled' where user_id = $1`, [ann]);
  assert.equal((await anon(db, 'select public.public_site($1) as p', ['ann'])).p, null);
  assert.equal((await anon(db, 'select public.public_lead($1,$2,$3,$4) as ok', ['ann', 'Cy', 'cy@example.com', 'Hi'])).ok, false);
  await assert.rejects(as(db, 'authenticated', ann, () => db.query(`update public.sites set title = 'x'`)));
});
