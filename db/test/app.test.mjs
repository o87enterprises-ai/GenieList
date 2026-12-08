// Migrations 0002-0004 on top of 0001: what visitors can read, the photo folder rules and the hardening.
// Supabase's auth and storage schemas are stood in for by the few pieces the migrations touch, so this checks our
// SQL, not Supabase Storage itself (bucket size and file type limits are enforced by their service).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = (name) => readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8');
const PRELUDE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

async function fresh() {
  const db = new PGlite();
  await db.exec(PRELUDE);
  for (const m of ['0001_init', '0002_app', '0003_storage', '0004_hardening']) await db.exec(sql(m));
  return db;
}
async function as(db, role, uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); }
}
const user = (db, email) => db.query(`insert into auth.users (email) values ($1) returning id`, [email]).then((r) => r.rows[0].id);
const listing = { property: { address: '1 A St', zip: '97224' } };
const newTour = (db, uid) => as(db, 'authenticated', uid, () =>
  db.query(`insert into tours (owner_id, title, listing) values ($1, 't', $2::jsonb) returning id`, [uid, JSON.stringify(listing)]).then((r) => r.rows[0].id));
const publicTour = (db, slug) => as(db, 'anon', null, () => db.query(`select public_tour($1) as r`, [slug]).then((r) => r.rows[0].r));
const denied = /permission denied|row-level security/;

test('visitors get the listing of a published tour and nothing else', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  const t = await newTour(db, a);
  const { r } = await as(db, 'authenticated', a, () => db.query(`select consume_publish($1) as r`, [t]).then((x) => x.rows[0]));
  assert.deepEqual(await publicTour(db, r.slug), listing);
  await assert.rejects(as(db, 'anon', null, () => db.query('select * from tours')), denied);
  const b = await user(db, 'b@example.com');
  const seen = await as(db, 'authenticated', b, () => db.query('select * from tours'));
  assert.equal(seen.rows.length, 0, 'another agent cannot read the row, published or not');
  await as(db, 'authenticated', a, () => db.query('select unpublish_tour($1)', [t]));
  assert.equal(await publicTour(db, r.slug), null);
});

test('an owner can keep a draft but still cannot publish by hand', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  const t = await newTour(db, a);
  await as(db, 'authenticated', a, () => db.query(`update tours set draft = '{"x":1}' where id = $1`, [t]));
  await assert.rejects(as(db, 'authenticated', a, () => db.query(`update tours set status = 'published' where id = $1`, [t])), denied);
});

test('photos: an agent writes and deletes only inside their own folder', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com'), b = await user(db, 'b@example.com');
  const put = (uid, name, bucket = 'photos') => as(db, uid ? 'authenticated' : 'anon', uid, () =>
    db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]));
  await put(a, `${a}/tour/1.jpg`);
  await assert.rejects(put(b, `${a}/tour/2.jpg`), denied);
  await assert.rejects(put(a, 'loose.jpg'), denied);
  await assert.rejects(put(a, `${a}/tour/3.jpg`, 'other'), denied);
  await assert.rejects(put(null, `${a}/tour/4.jpg`), denied);
  const del = (uid) => as(db, 'authenticated', uid, () => db.query('delete from storage.objects').then((r) => r.affectedRows));
  // no select policy exists, so a delete without a filter is what shows which rows the delete policy covers
  assert.equal(await del(b), 0);
  assert.equal(await del(a), 1);
  const bucket = (await db.query(`select * from storage.buckets where id = 'photos'`)).rows[0];
  assert.equal(bucket.public, true);
  assert.deepEqual(bucket.allowed_mime_types, ['image/jpeg']);
});

test('hardening: search_path is pinned and the sign-up trigger cannot be called', async () => {
  const db = await fresh();
  const { rows } = await db.query(`select proname, proconfig from pg_proc where proname in ('listing_key_of', 'tours_before_write')`);
  assert.equal(rows.length, 2);
  rows.forEach((f) => assert.deepEqual(f.proconfig, ['search_path=public'], f.proname));
  for (const role of ['anon', 'authenticated']) {
    const r = await db.query(`select has_function_privilege($1, 'public.handle_new_user()', 'execute') as ok`, [role]);
    assert.equal(r.rows[0].ok, false, role);
  }
});
