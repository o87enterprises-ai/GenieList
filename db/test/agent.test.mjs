// 0007: the agent's tables are for the Worker only.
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
const TABLES = ['agent_keys', 'agent_looks', 'agent_log'];

async function fresh() {
  const db = new PGlite();
  await db.exec(PRELUDE);
  await db.exec(sql('0001_init'));
  await db.exec(sql('0007_agent'));
  const id = await db.query(`insert into auth.users (email) values ('a@x.test') returning id`).then((r) => r.rows[0].id);
  await db.query(`insert into agent_keys (user_id, groq_key) values ($1, 'sealed')`, [id]);
  await db.query(`insert into agent_looks (user_id, look) values ($1, '{"mood":"calm"}')`, [id]);
  await db.query(`insert into agent_log (user_id, action, ok) values ($1, 'sign_out', true)`, [id]);
  return { db, id };
}

test('browsers cannot touch them, even their own rows', async () => {
  const { db, id } = await fresh();
  for (const role of ['anon', 'authenticated']) {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
    await db.exec(`set role ${role}`);
    for (const t of TABLES) {
      await assert.rejects(db.query(`select * from ${t}`), /permission denied/, `${role} ${t}`);
      await assert.rejects(db.query(`delete from ${t}`), /permission denied/, `${role} ${t}`);
    }
    await db.exec('reset role');
  }
});

test('row level security is on with no policies, and rows go with the account', async () => {
  const { db, id } = await fresh();
  const rls = await db.query(`select relname, relrowsecurity, (select count(*)::int from pg_policy p where p.polrelid = c.oid) as n
    from pg_class c where relname = any($1) order by relname`, [TABLES]);
  assert.deepEqual(rls.rows.map((r) => [r.relrowsecurity, r.n]), [[true, 0], [true, 0], [true, 0]]);
  await db.query(`delete from auth.users where id = $1`, [id]);
  for (const t of TABLES) assert.equal((await db.query(`select * from ${t}`)).rows.length, 0, t);
});

test('the Worker can read and write them without any default grants', async () => {
  const { db, id } = await fresh();
  await db.exec('set role service_role');
  await db.query(`update agent_keys set groq_key = 'again'`);
  for (const t of TABLES) {
    assert.equal((await db.query(`select * from ${t}`)).rows.length, 1, t);
    await db.query(`delete from ${t}`);
  }
  await db.query(`insert into agent_log (user_id, action, ok) values ($1, 'sign_out', true)`, [id]);
});

test('the record stops growing at 200 rows a person a day', async () => {
  const { db, id } = await fresh();
  const other = await db.query(`insert into auth.users (email) values ('b@x.test') returning id`).then((r) => r.rows[0].id);
  const count = (u) => db.query(`select count(*)::int as n from agent_log where user_id = $1`, [u]).then((r) => r.rows[0].n);
  const add = (u) => db.query(`insert into agent_log (user_id, action, ok) values ($1, 'sign_out', true)`, [u]);
  await db.exec('set role service_role');
  for (let i = 0; i < 210; i++) await add(id);
  assert.equal(await count(id), 200);
  await add(other);
  assert.equal(await count(other), 1);
  await db.exec(`reset role; update agent_log set created_at = created_at - interval '2 days'; set role service_role`);
  await add(id);
  assert.equal(await count(id), 201);
});
