// Leads and visits from a public tour (0008): anyone may send, only the tour's owner may read.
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
  for (const n of ['0001_init', '0002_app', '0008_leads']) await db.exec(sql(n));
  const user = async () => (await db.query('insert into auth.users default values returning id')).rows[0].id;
  const [ann, bob] = [await user(), await user()];
  const listing = JSON.stringify({ property: { address: '12 Oak St' } });
  const tour = (slug, status) => db.query(
    `insert into public.tours (owner_id, listing, listing_key, slug, status) values ($1, $2, $3, $3, $4)`, [ann, listing, slug, status]);
  await tour('oak', 'published');
  await tour('hidden', 'draft');
  return { db, ann, bob };
}
async function as(db, role, uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const send = (db, slug, name = 'Cy', reach = 'cy@example.com', message = 'Hi') =>
  as(db, 'anon', null, async () => (await db.query('select public.public_lead($1,$2,$3,$4) as ok', [slug, name, reach, message])).rows[0].ok);
const visit = (db, slug) => as(db, 'anon', null, () => db.query('select public.public_visit($1)', [slug]));
const rows = (db, role, uid, q) => as(db, role, uid, async () => (await db.query(q)).rows);

test('a visitor can send a message; only the owner reads and deletes it', async () => {
  const { db, ann, bob } = await fresh();
  assert.equal(await send(db, 'oak'), true);
  const mine = await rows(db, 'authenticated', ann, 'select * from public.tour_leads');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].source, '12 Oak St');
  assert.deepEqual(await rows(db, 'authenticated', bob, 'select * from public.tour_leads'), []);
  await assert.rejects(rows(db, 'anon', null, 'select * from public.tour_leads'), /permission denied/);
  await as(db, 'authenticated', bob, () => db.query('delete from public.tour_leads'));
  assert.equal((await rows(db, 'authenticated', ann, 'select * from public.tour_leads')).length, 1);
  await as(db, 'authenticated', ann, () => db.query('delete from public.tour_leads'));
  assert.equal((await rows(db, 'authenticated', ann, 'select * from public.tour_leads')).length, 0);
});

test('nobody can write the tables directly', async () => {
  const { db, ann } = await fresh();
  for (const q of ['insert into public.tour_leads default values', 'insert into public.tour_visits default values', 'update public.tour_visits set n = 9'])
    await assert.rejects(rows(db, 'authenticated', ann, q), /permission denied/);
});

test('drafts, unknown tours and empty messages are refused, and long ones are cut', async () => {
  const { db, ann } = await fresh();
  assert.equal(await send(db, 'hidden'), false);
  assert.equal(await send(db, 'nope'), false);
  assert.equal(await send(db, 'oak', '  '), false);
  assert.equal(await send(db, 'oak', 'n'.repeat(500), 'r', 'm'.repeat(5000)), true);
  const [r] = await rows(db, 'authenticated', ann, 'select * from public.tour_leads');
  assert.equal(r.name.length, 120);
  assert.equal(r.message.length, 2000);
});

test('one tour takes at most 20 messages an hour', async () => {
  const { db } = await fresh();
  for (let i = 0; i < 20; i++) assert.equal(await send(db, 'oak'), true);
  assert.equal(await send(db, 'oak'), false);
});

test('visits are counted by the hour and seen only by the owner', async () => {
  const { db, ann, bob } = await fresh();
  await visit(db, 'oak'); await visit(db, 'oak'); await visit(db, 'hidden');
  const mine = await rows(db, 'authenticated', ann, 'select n, source from public.tour_visits');
  assert.deepEqual(mine, [{ n: 2, source: '12 Oak St' }]);
  assert.deepEqual(await rows(db, 'authenticated', bob, 'select * from public.tour_visits'), []);
});

test('0012: an owner can follow up their own lead but not rewrite what the visitor sent', async () => {
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    create table public.tour_leads (id uuid primary key default gen_random_uuid(), owner_id uuid not null, name text);
    alter table public.tour_leads enable row level security;
    create policy r on public.tour_leads for select to authenticated using (owner_id = auth.uid());
    grant all on public.tour_leads to anon, authenticated;`);
  await db.exec(readFileSync(new URL('../migrations/0012_crm.sql', import.meta.url), 'utf8'));
  const [me, other] = ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222'];
  await db.query(`insert into tour_leads (owner_id, name) values ($1, 'mine'), ($2, 'theirs')`, [me, other]);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [me]);
  await db.exec('set role authenticated');
  assert.equal((await db.query(`update tour_leads set status = 'contacted', follow_up = '2026-05-30' returning name`)).rows.map((r) => r.name).join(), 'mine');
  await assert.rejects(db.query(`update tour_leads set name = 'x'`), /permission denied/);
});