// Runs db/migrations/0001_init.sql in an in-memory Postgres (PGlite) with Supabase's roles and default table
// grants simulated, then checks the publish rules, the trial, credits, subscriptions and the access rules.
// Not covered: true concurrency (PGlite is single-connection). The per-person advisory lock and the unique
// indexes are what protect that in production.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const MIGRATION = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const PRELUDE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- what Supabase does for every new object in public: hand it to the API roles. The migration must take it back.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

async function fresh() {
  const db = new PGlite();
  await db.exec(PRELUDE);
  await db.exec(MIGRATION);
  return db;
}
// run fn as a role (and, for signed-in roles, as a user), always restoring the superuser afterwards
async function as(db, role, uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); }
}
const user = (db, email) => db.query(`insert into auth.users (email) values ($1) returning id`, [email]).then((r) => r.rows[0].id);
const L = (address, zip = '97224') => JSON.stringify({ property: { address, zip, city: 'King City' } });
const newTour = (db, uid, address, zip) =>
  as(db, 'authenticated', uid, () => db.query(`insert into tours (owner_id, title, listing) values ($1, 't', $2::jsonb) returning id`, [uid, L(address, zip)]).then((r) => r.rows[0].id));
const publish = (db, uid, tour) => as(db, 'authenticated', uid, () => db.query(`select consume_publish($1) as r`, [tour]).then((r) => r.rows[0].r));
const status = (db, uid) => as(db, 'authenticated', uid, () => db.query(`select entitlement_status() as r`).then((r) => r.rows[0].r));
const grant = (db, uid, n, ref) => as(db, 'service_role', null, () => db.query(`select grant_credits($1, $2, $3) as b`, [uid, n, ref]).then((r) => r.rows[0].b));
const tourRow = (db, id) => db.query(`select status, slug from tours where id = $1`, [id]).then((r) => r.rows[0]);

test('a new sign-up gets a profile', async () => {
  const db = await fresh();
  const u = await user(db, 'a@example.com');
  const { rows } = await db.query(`select email from profiles where id = $1`, [u]);
  assert.equal(rows[0].email, 'a@example.com');
});

test('free use: the first tour publishes, the second needs payment', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  assert.equal((await status(db, a)).free_use_available, true);
  const t1 = await newTour(db, a, '11490 SW Crown Dr #2');
  const r1 = await publish(db, a, t1);
  assert.equal(r1.allowed, true); assert.equal(r1.source, 'free_use');
  assert.match(r1.slug, /^11490-sw-crown-dr-2-[0-9a-f]{6}$/);
  assert.equal((await tourRow(db, t1)).status, 'published');
  assert.equal((await status(db, a)).free_use_available, false);
  const t2 = await newTour(db, a, '22 Other St');
  const r2 = await publish(db, a, t2);
  assert.deepEqual([r2.allowed, r2.reason], [false, 'payment_required']);
  assert.equal((await tourRow(db, t2)).status, 'draft');
});

test('free use is also one per listing address, whoever asks', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com'), b = await user(db, 'b@example.com');
  await publish(db, a, await newTour(db, a, '11490 SW Crown Dr #2'));
  const tb = await newTour(db, b, '11490 sw crown dr. #2', '97224');   // same place, different spelling
  const rb = await publish(db, b, tb);
  assert.deepEqual([rb.allowed, rb.reason], [false, 'free_use_listing_taken']);
  const other = await publish(db, b, await newTour(db, b, '5 Elm Ct'));   // B's free use is still intact
  assert.equal(other.source, 'free_use');
});

test('credits are spent before the free use, and re-publishing never charges twice', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  assert.equal(await grant(db, a, 2, 'pay_1'), 2);
  assert.equal(await grant(db, a, 2, 'pay_1'), 2, 'the same payment reference must not add credits twice');
  const t1 = await newTour(db, a, '1 A St'), t2 = await newTour(db, a, '2 B St'), t3 = await newTour(db, a, '3 C St'), t4 = await newTour(db, a, '4 D St');
  assert.equal((await publish(db, a, t1)).source, 'credit');
  assert.equal((await publish(db, a, t1)).source, 'already_paid');
  assert.equal((await status(db, a)).credits, 1);
  assert.equal((await publish(db, a, t2)).source, 'credit');
  assert.equal((await status(db, a)).credits, 0);
  assert.equal((await publish(db, a, t3)).source, 'free_use');
  assert.equal((await publish(db, a, t4)).allowed, false);
});

test('unpublish and re-publish are free; the address is locked once published', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  const t = await newTour(db, a, '11490 SW Crown Dr #2');
  const first = await publish(db, a, t);
  await as(db, 'authenticated', a, () => db.query(`select unpublish_tour($1)`, [t]));
  assert.equal((await tourRow(db, t)).status, 'archived');
  const again = await publish(db, a, t);
  assert.deepEqual([again.source, again.slug], ['already_paid', first.slug]);
  await as(db, 'authenticated', a, () => db.query(`update tours set title = 'new title' where id = $1`, [t]));  // allowed
  await assert.rejects(() => as(db, 'authenticated', a, () =>
    db.query(`update tours set listing = $2::jsonb where id = $1`, [t, L('999 Different Rd')])), /address_locked/);
});

test('a tour needs an address', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  await assert.rejects(() => as(db, 'authenticated', a, () =>
    db.query(`insert into tours (owner_id, listing) values ($1, '{"property":{}}'::jsonb)`, [a])), /listing_incomplete/);
});

test('free trial: off until configured, once per person, capped, and it ends', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  assert.equal((await status(db, a)).trial_available, false);
  const off = await as(db, 'authenticated', a, () => db.query(`select start_trial() as r`).then((r) => r.rows[0].r));
  assert.deepEqual([off.started, off.reason], [false, 'trial_not_configured']);

  await db.exec(`update billing_config set value = '14' where key = 'trial_days'; update billing_config set value = '2' where key = 'trial_tours'`);
  assert.equal((await status(db, a)).trial_available, true);
  const on = await as(db, 'authenticated', a, () => db.query(`select start_trial() as r`).then((r) => r.rows[0].r));
  assert.deepEqual([on.started, on.days], [true, 14]);
  const twice = await as(db, 'authenticated', a, () => db.query(`select start_trial() as r`).then((r) => r.rows[0].r));
  assert.equal(twice.reason, 'trial_already_used');
  assert.equal((await status(db, a)).subscription.status, 'trialing');

  const ts = [];
  for (const addr of ['1 A St', '2 B St', '3 C St', '4 D St']) ts.push(await newTour(db, a, addr));
  assert.equal((await publish(db, a, ts[0])).source, 'trial');
  assert.equal((await publish(db, a, ts[1])).source, 'trial');
  assert.equal((await publish(db, a, ts[2])).source, 'free_use');       // trial cap (2) reached, falls through to the free use
  assert.equal((await publish(db, a, ts[3])).allowed, false);

  await db.exec(`update subscriptions set trial_ends_at = now() - interval '1 day'`);    // the trial window closes
  assert.equal((await status(db, a)).subscription, null);
  const late = await newTour(db, a, '5 E St');
  assert.equal((await publish(db, a, late)).allowed, false);
});

test('subscription: quota per period, unlimited plans, and dead subscriptions are ignored', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com');
  await db.query(`insert into subscriptions (user_id, plan, status, tours_included, current_period_start, current_period_end)
                  values ($1, 'starter', 'active', 2, now() - interval '1 day', now() + interval '29 days')`, [a]);
  const ts = [];
  for (const addr of ['1 A St', '2 B St', '3 C St', '4 D St']) ts.push(await newTour(db, a, addr));
  assert.equal((await publish(db, a, ts[0])).source, 'subscription');
  assert.equal((await publish(db, a, ts[1])).source, 'subscription');
  assert.equal((await publish(db, a, ts[2])).source, 'free_use');       // quota used up
  assert.equal((await publish(db, a, ts[3])).allowed, false);
  // a new billing period starts: the quota resets
  await db.exec(`update subscriptions set current_period_start = now() + interval '1 second'`);
  const more = await newTour(db, a, '6 F St');
  assert.equal((await publish(db, a, more)).source, 'subscription');

  const b = await user(db, 'b@example.com');
  await db.query(`insert into subscriptions (user_id, plan, status, tours_included, current_period_end)
                  values ($1, 'pro', 'active', null, now() + interval '29 days')`, [b]);
  for (let i = 0; i < 5; i++) assert.equal((await publish(db, b, await newTour(db, b, `${i} Pro Way`))).source, 'subscription');

  const c = await user(db, 'c@example.com');
  await db.query(`insert into subscriptions (user_id, plan, status) values ($1, 'starter', 'canceled'), ($1, 'old', 'past_due')`, [c]);
  assert.equal((await publish(db, c, await newTour(db, c, '9 Gone Ln'))).source, 'free_use');
});

test('access rules: who can see and do what', async () => {
  const db = await fresh();
  const a = await user(db, 'a@example.com'), b = await user(db, 'b@example.com');
  const pub = await newTour(db, a, '1 Public St'), draft = await newTour(db, a, '2 Draft St');
  const { slug } = await publish(db, a, pub);
  const visible = (role, uid) => as(db, role, uid, () => db.query(`select id from tours`).then((r) => r.rows.map((x) => x.id)));

  assert.deepEqual(await visible('anon', null), [pub], 'visitors see published tours only');
  assert.deepEqual((await visible('authenticated', b)), [pub], "B cannot see A's draft");
  assert.deepEqual((await visible('authenticated', a)).sort(), [pub, draft].sort());
  assert.ok(slug);

  // clients can never publish by hand, move a tour to someone else, or touch the ledger
  await assert.rejects(() => as(db, 'authenticated', a, () => db.query(`update tours set status = 'published' where id = $1`, [draft])), /permission denied/);
  await assert.rejects(() => as(db, 'authenticated', a, () => db.query(`update tours set slug = 'mine' where id = $1`, [draft])), /permission denied/);
  await assert.rejects(() => as(db, 'authenticated', a, () => db.query(`update tours set owner_id = $2 where id = $1`, [draft, b])), /permission denied/);
  await assert.rejects(() => as(db, 'authenticated', a, () => db.query(
    `insert into tours (owner_id, listing, status) values ($1, $2::jsonb, 'published')`, [a, L('3 Sneaky St')])), /permission denied/);
  await assert.rejects(() => as(db, 'authenticated', a, () => db.query(
    `insert into usage_events (user_id, kind, amount) values ($1, 'credit_purchase', 100)`, [a])), /permission denied/);
  await assert.rejects(() => as(db, 'authenticated', a, () => db.query(`select grant_credits($1, 5, 'x')`, [a])), /permission denied/);
  await assert.rejects(() => as(db, 'authenticated', a, () => db.query(`select * from billing_config`)), /permission denied/);
  await assert.rejects(() => as(db, 'anon', null, () => db.query(`select consume_publish($1)`, [draft])), /permission denied/);

  // other people's money and tours are invisible
  const events = await as(db, 'authenticated', b, () => db.query(`select count(*)::int as n from usage_events`).then((r) => r.rows[0].n));
  assert.equal(events, 0);
  await assert.rejects(() => publish(db, b, draft), /tour_not_found/);

  // owners can delete drafts, not published tours
  await as(db, 'authenticated', a, () => db.query(`delete from tours where id = $1`, [draft]));
  await as(db, 'authenticated', a, () => db.query(`delete from tours where id = $1`, [pub]));
  assert.equal((await db.query(`select count(*)::int as n from tours where id = $1`, [pub])).rows[0].n, 1, 'a published tour survives delete');
  assert.equal((await db.query(`select count(*)::int as n from tours where id = $1`, [draft])).rows[0].n, 0);
});
