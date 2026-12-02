# Free use, trial, credits and subscriptions

All of this is enforced in the database (`db/migrations/0001_init.sql`), because anything that only lives in the
browser can be edited by the person using it. Tests: `npm run test:db` (needs `npm install`; runs a real Postgres
engine in memory).

## When does a tour cost something?

A tour is paid for **once, when it is first published**. Editing is free. Re-publishing the same tour is free.

When someone presses Publish, `consume_publish(tour)` tries these in order and stops at the first that works:

1. **Subscription or trial** with room left (a quota per billing period; a trial has its own window and optional cap)
2. **A prepaid credit** (pay-per-use)
3. **The one free use** (once per person, and once per listing address)
4. Otherwise it answers `allowed: false` with a reason, and the page shows the paywall

Credits come before the free use on purpose: someone who has paid keeps their free tour for later.

## Guard rails

- One free use per person **and** one per listing address (spelling and punctuation are ignored), so the same home
  can't be given a free tour by a second account.
- Once published, a tour's address can't be changed (otherwise one paid tour could be reused for every listing).
- A trial can be started once per person.
- Clients can't publish, set a slug, or touch usage and billing rows directly. Only the database functions can.
- Credits are added only by the payment webhook (service role), and safely retry with the same payment reference.

## What is still undecided (set as data, not code)

| Setting | Where | Now |
|---|---|---|
| Trial length (days) | `billing_config.trial_days` | **empty = trials off** |
| Tours allowed during a trial | `billing_config.trial_tours` | **empty = no cap** |
| Subscription tours per period | `subscriptions.tours_included` | set per plan when a subscription is created |
| Prices (per tour, per plan) | the payment provider, not this database | **not chosen** |

## Not built yet

- Signing in (the database expects Supabase Auth) and the account / paywall screens
- Taking payment: no payment provider is connected, so nothing creates `subscriptions` rows or calls `grant_credits`
- Uploading photos to storage and the public page that plays a published tour by its slug
- True concurrency is untested here (the in-memory database has one connection). The per-person lock and the unique
  indexes are what protect it in production; it should be tried against the real project before launch.
- The free use can still be gamed with many accounts and many real addresses. Requiring a verified email (and maybe a
  phone number) is the usual next step.
