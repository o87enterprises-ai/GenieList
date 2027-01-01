# GenieList handoff (2026-12-31)

Start here. This repository is public: keep names, emails, account ids and keys out of it.

## Live now

| What | Where | Publish with |
|---|---|---|
| App | https://genielist.truegle.info | `npx wrangler deploy -c wrangler.jsonc` |
| Press page | https://genielist-epk.o87enterprises.workers.dev | `npm run deploy:epk` |
| No-sign-in demo | `genielist-demo` Worker | `npm run deploy:demo` |

Publish from an up-to-date `main`. All three are published by hand; merging does not publish.

- **Sign-up email:** works, sent through Resend from truegle.info.
- **AI:** everyone shares one Google key on Google's **free** plan (`SHARED_AI_KEY`, with `SHARED_AI_FREE` in `wrangler.jsonc`).
  Google allows about 500 requests a day for that model, roughly 35 tours a day for all users together. A person's own saved
  keys are used first.
- **Payments:** Stripe is in **test mode**. Anyone who knows Stripe's test card can get a paid plan free until this changes.
- **Last full test (2026-12-31):** floor plan plus 31 photos became a draft tour in under 90 seconds on the Google key. Facts,
  room dots, door box and photo placement were right.

## Parked: waiting on the partner

1. **Name and domain.** Buy nothing until the partner agrees. After that, the new address has to change in:
   - the app's Cloudflare custom domain
   - Supabase: Site URL and redirect URLs
   - Resend: verify the domain, then change the sender address in Supabase
   - Stripe: the webhook address
   - links on the press page and in the demo
2. **Invite the mentor as the first tester.** Do not send it until the owner says so.
   - Invite by email from Supabase, so they choose their own password.
   - Free Platinum, no Stripe: add a `public.subscriptions` row with `plan = 'platinum'`, `status = 'active'`, `provider = 'internal'`
     and no `current_period_end`.
   - To end it, set `status = 'canceled'`; to block sign-in too, ban the user in Supabase.
   - Tell them first that Google may learn from what is sent on the free plan, so no private client details.

## Before selling

- [ ] Turn on Google billing with a spending cap, then remove `SHARED_AI_FREE`. That switches to the larger model, so run one
      tour again, check the real cost in `ai_usage`, and adjust `ai_limits`.
- [ ] Stripe live keys. A separate GenieList Stripe account is best: the current one is shared with other apps and shows the
      owner's personal name at checkout. `scripts/stripe-setup.ps1` does the setup.
- [ ] Buy a plan with a card at checkout. Only the GENIE50 code path has been tested, and its 50% off after the free month has not.
- [ ] Sample listing photos on the press page and demo: get permission from the photographer or brokerage, or replace them.
- [ ] About section: names and photos, if the owner and partner want them shown.
- [ ] Supabase paid plan ($25 a month). The free one pauses after a week without activity and takes sign-in down with it.
- [ ] "10 minutes" claim: one test at human speed took about 10 minutes on the older, slower key. Time a few real users before using it.

## Small things

- The "limit reached" message is covered by automated tests but has not been seen live.
- The owner's account holds three private test tours (100 Test Street, 200 Sample Avenue, 300 Sample Avenue). Delete when told to.
- Foyers and halls come out with no photos unless someone took one inside them.

## Tests

`npm run test:db`, `npm run test:billing`, `npm run test:agent`. The browser tests in `tests/*.e2e.cjs` are described in
`tests/README.md`.

Browser tests on 2026-12-31: five of eight pass. `editor` (files not found when served as plain files) and `multiunit` (times out at
line 46) fail the same way on the code before this release. `smooth` depends on timing and can fail on a busy computer. Fix or
update these tests.
