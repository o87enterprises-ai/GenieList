// Self-hosted pages (0011): connected accounts, free or paid, may save pages; our own /s/ hosting stays paid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = (n) => readFileSync(new URL(`../migrations/${n}.sql`, import.meta.url), 'utf8');
const PRELUDE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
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
  for (const n of ['0001_init', '0002_app', '0005_admins', '0006_limits', '0008_leads', '0009_sites', '0011_cloudflare']) await db.exec(sql(n));
  const user = async () => (await db.query('insert into auth.users default values returning id')).rows[0].id;
  const [paid, free] = [await user(), await user()];
  await db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'pro', 'active')`, [paid]);
  return { db, paid, free };
}
async function as(db, role, uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const connect = (db, uid) => as(db, 'service_role', null, () => db.query(
  `insert into public.cf_connections (user_id, account_id, account_name, refresh_token) values ($1, 'acc', 'Ann', 'sealed')`, [uid]));
const add = (db, uid, slug) => as(db, 'authenticated', uid, () => db.query(
  `insert into public.sites (id, slug, look, palette, title, data) values ($1,$2,'director','ember',$2,'{}')
   on conflict (id) do update set id = excluded.id, title = excluded.title`, [crypto.randomUUID(), slug]));
const anon = (db, q, args) => as(db, 'anon', null, async () => (await db.query(q, args)).rows[0]);
const lead = async (db, slug) => (await anon(db, 'select public.public_lead($1,$2,$3,$4) as ok', [slug, 'Cy', 'cy@example.com', 'Hi'])).ok;

test('a connected free account can save a page, an unconnected one cannot', async () => {
  const { db, free } = await fresh();
  await assert.rejects(add(db, free, 'free'));
  await connect(db, free);
  await add(db, free, 'free');
  const can = await as(db, 'authenticated', free, async () => (await db.query('select public.can_save_pages() as ok')).rows[0].ok);
  assert.equal(can, true);
});

test('a free page stays dark at /s/', async () => {
  const { db, free } = await fresh();
  await connect(db, free);
  await add(db, free, 'free');
  assert.equal((await anon(db, 'select public.public_site($1) as p', ['free'])).p, null);
});

test('messages and visits reach a connected free owner, also after disconnecting a page that is out', async () => {
  const { db, free } = await fresh();
  await connect(db, free);
  await add(db, free, 'free');
  assert.equal(await lead(db, 'free'), true);
  await anon(db, 'select public.public_site_visit($1)', ['free']);
  assert.equal((await db.query('select count(*)::int as n from public.site_visits')).rows[0].n, 1);
  await db.query(`update public.cf_connections set refresh_token = null`);
  assert.equal(await lead(db, 'free'), false); // never published out
  await db.query(`update public.sites set external_url = 'https://x.workers.dev/free/'`);
  assert.equal(await lead(db, 'free'), true);
});

test('a paid page says where it moved', async () => {
  const { db, paid } = await fresh();
  await add(db, paid, 'ann');
  await db.query(`update public.sites set external_url = 'https://ann.workers.dev/ann/'`);
  assert.equal((await anon(db, 'select public.public_site($1) as p', ['ann'])).p.url, 'https://ann.workers.dev/ann/');
});

test('a page saved after disconnecting is served by us again', async () => {
  const { db, paid } = await fresh();
  await add(db, paid, 'ann');
  await db.query(`update public.sites set external_url = 'https://ann.workers.dev/ann/'`);
  await as(db, 'authenticated', paid, () => db.query(`update public.sites set title = 'new'`));
  assert.equal((await anon(db, 'select public.public_site($1) as p', ['ann'])).p.url, null);
});

test('one account cannot fill the database with pages, and can still edit at the limit', async () => {
  const { db, paid } = await fresh();
  const ids = [];
  for (let n = 0; n < 100; n++) {
    ids.push(crypto.randomUUID());
    await db.query(`insert into public.sites (id, owner_id, slug, look, title, data) values ($1,$2,$3,'director','t','{}')`, [ids[n], paid, 'p' + n]);
  }
  await assert.rejects(add(db, paid, 'one-more'));
  await as(db, 'authenticated', paid, () => db.query(
    `insert into public.sites (id, slug, look, title, data) values ($1,'p0','director','new','{}') on conflict (id) do update set title = excluded.title`, [ids[0]]));
});

test('browsers cannot read connections or states, or set where a page lives', async () => {
  const { db, paid } = await fresh();
  await add(db, paid, 'ann');
  for (const t of ['cf_connections', 'cf_states']) {
    await assert.rejects(as(db, 'authenticated', paid, () => db.query(`select * from public.${t}`)));
    await assert.rejects(anon(db, `select * from public.${t}`));
  }
  await assert.rejects(as(db, 'authenticated', paid, () => db.query(`update public.sites set external_url = 'https://evil.test'`)));
  await assert.rejects(as(db, 'authenticated', paid, () => db.query(
    `insert into public.sites (id, slug, look, title, data, external_url) values (gen_random_uuid(),'b','director','b','{}','https://evil.test')`)));
});
