// 0014: what the shared AI key may cost, for each person and for everyone.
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
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;
async function fresh() {
  const db = new PGlite();
  await db.exec(PRELUDE);
  for (const n of ['0001_init', '0006_limits', '0014_shared_ai']) await db.exec(sql(n));
  const user = (email) => db.query(`insert into auth.users (email) values ($1) returning id`, [email]).then((r) => r.rows[0].id);
  const use = async (id, kind, reserve = 100, total = 50_000_000) => {
    await db.exec('set role service_role');
    try { return (await db.query(`select use_ai($1, $2, $3, $4) as r`, [id, kind, reserve, total])).rows[0].r; } finally { await db.exec('reset role'); }
  };
  return { db, user, use };
}

test('free: 15 messages and 1 photo sort, counted apart, back after 30 days', async () => {
  const { db, user, use } = await fresh();
  const a = await user('a@x.test'), b = await user('b@x.test');
  for (let i = 0; i < 15; i++) assert.equal((await use(a, 'chat')).allowed, true);
  const no = await use(a, 'chat');
  assert.deepEqual([no.allowed, no.why, no.plan, no.chats], [false, 'chats', 'free', 15]);
  assert.ok(Date.parse(no.next_at) > Date.now() + 29 * 864e5);
  assert.equal((await use(a, 'plan')).allowed, true);
  assert.equal((await use(a, 'plan')).why, 'tours');
  assert.equal((await use(a, 'photos')).allowed, true);
  assert.equal((await use(b, 'chat')).allowed, true);
  await db.exec(`update ai_usage set created_at = created_at - interval '31 days'`);
  assert.equal((await use(a, 'chat')).allowed, true);
});

test('nobody costs more than their plan ceiling, and a paid plan raises it', async () => {
  const { db, user, use } = await fresh();
  const a = await user('a@x.test');
  assert.equal((await use(a, 'photos', 350_000)).allowed, true);
  assert.equal((await use(a, 'photos', 1)).why, 'ceiling');
  await db.query(`insert into subscriptions (user_id, plan, status, current_period_end) values ($1, 'pro', 'active', now() + interval '29 days')`, [a]);
  assert.equal((await use(a, 'photos', 2_650_000)).allowed, true);
  assert.equal((await use(a, 'photos', 1)).why, 'ceiling');
});

test('everyone together stops at the total, even after an account is deleted', async () => {
  const { db, user, use } = await fresh();
  const a = await user('a@x.test'), b = await user('b@x.test');
  await use(a, 'chat', 500, 1000);
  await db.query('delete from auth.users where id = $1', [a]);
  assert.equal((await use(b, 'chat', 501, 1000)).why, 'total');
  assert.equal((await use(b, 'chat', 500, 1000)).allowed, true);
});

test('browsers cannot see or spend it; the Worker can correct a cost', async () => {
  const { db, user, use } = await fresh();
  const a = await user('a@x.test'), { id } = await use(a, 'chat');
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    await assert.rejects(db.query('select * from ai_usage'), /permission denied/);
    await assert.rejects(db.query('select * from ai_limits'), /permission denied/);
    await assert.rejects(db.query(`select use_ai($1, 'chat', 1, 1)`, [a]), /permission denied/);
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  await db.query('update ai_usage set cost = 5 where id = $1', [id]);
  await db.query('delete from ai_usage where id = $1', [id]);
  await db.exec('reset role');
});
