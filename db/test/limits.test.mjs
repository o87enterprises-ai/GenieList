// The plan limits from 0006: how often each plan may use each feature, over a rolling window.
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
  await db.exec(sql('0001_init'));
  await db.exec(sql('0006_limits'));
  return db;
}
async function as(db, uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const user = (db, email) => db.query(`insert into auth.users (email) values ($1) returning id`, [email]).then((r) => r.rows[0].id);
const subscribe = (db, uid, plan, status = 'active') => db.query(
  `insert into subscriptions (user_id, plan, status, current_period_end) values ($1, $2, $3, now() + interval '29 days')`, [uid, plan, status]);
const use = (db, uid, feature, item) => as(db, uid, () => db.query(`select use_feature($1, $2) as r`, [feature, item]).then((x) => x.rows[0].r));
const publish = async (db, uid, address) => as(db, uid, async () => {
  const t = await db.query(`insert into tours (owner_id, title, listing) values ($1, 't', $2::jsonb) returning id`,
    [uid, JSON.stringify({ property: { address, zip: '97224' } })]);
  return db.query(`select consume_publish($1) as r`, [t.rows[0].id]).then((x) => x.rows[0].r);
});
const age = (db, days) => db.exec(`update feature_uses set created_at = created_at - interval '${days} days';
  update usage_events set created_at = created_at - interval '${days} days'`);

test('free: each feature once every 30 days, the same item again is free', async () => {
  const db = await fresh();
  const a = await user(db, 'a@x.test');
  assert.equal((await use(db, a, 'ads', 'home-1')).allowed, true);
  assert.equal((await use(db, a, 'ads', 'home-1')).allowed, true);
  const no = await use(db, a, 'ads', 'home-2');
  assert.deepEqual([no.allowed, no.plan], [false, 'free']);
  assert.equal((await use(db, a, 'mail', 'list-1')).allowed, true, 'each feature has its own count');
  await age(db, 31);
  assert.equal((await use(db, a, 'ads', 'home-2')).allowed, true);
});

test('paid plans: pro 1 a week, premium 3 a week, platinum 1 a day; past due is free', async () => {
  const db = await fresh();
  for (const [plan, count, days] of [['pro', 1, 7], ['premium', 3, 7], ['platinum', 1, 1]]) {
    const u = await user(db, plan + '@x.test');
    await subscribe(db, u, plan);
    for (let i = 0; i < count; i++) assert.equal((await use(db, u, 'post', 'p' + i)).allowed, true, plan);
    assert.equal((await use(db, u, 'post', 'more')).allowed, false, plan);
    await db.exec(`update feature_uses set created_at = created_at - interval '${days} days 1 minute'`);
    assert.equal((await use(db, u, 'post', 'more')).allowed, true, plan);
  }
  const late = await user(db, 'late@x.test');
  await subscribe(db, late, 'platinum', 'past_due');
  await use(db, late, 'site', '1');
  assert.equal((await use(db, late, 'site', '2')).plan, 'free');
});

test('tours follow the same limits', async () => {
  const db = await fresh();
  const a = await user(db, 'a@x.test');
  assert.equal((await publish(db, a, '1 A St')).source, 'free_use');
  assert.equal((await publish(db, a, '2 B St')).reason, 'payment_required');
  await age(db, 31);
  assert.equal((await publish(db, a, '3 C St')).source, 'free_use');
  const p = await user(db, 'p@x.test');
  await subscribe(db, p, 'premium');
  for (const n of ['4', '5', '6']) assert.equal((await publish(db, p, n + ' D St')).source, 'subscription');
  assert.equal((await publish(db, p, '7 D St')).reason, 'limit_reached');
});

test('nobody can write the counts or the limits directly', async () => {
  const db = await fresh();
  const a = await user(db, 'a@x.test');
  await assert.rejects(as(db, a, () => db.query(`delete from feature_uses`)), /permission denied/);
  await assert.rejects(as(db, a, () => db.query(`update plan_limits set uses = 999`)), /permission denied/);
});
