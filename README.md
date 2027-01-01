# GenieList

What is live and what is still open: [HANDOFF.md](HANDOFF.md).

Turns a listing's photos and floor plan into an interactive, Solenne-style tour: hover the building, step into the unit,
tap a room on the floor plan, and glide into its photos. Working name.

```
photos + floor plan --> ingest/  --> listing.json + review list --> editor/  --> listing.json --> template/ (the tour)
```

| Folder | What it is | State |
|---|---|---|
| `template/` | The tour viewer. Plain HTML/CSS/JS plus vendored three.js, no build. Everything comes from one `listing.json`. A 3D cutaway of the unit built from the real plan, with camera transitions between building, unit and room; optional per-step video clips; multi-unit; phone layouts; flat-plan fallback | working |
| `ingest/` | Prototype that builds `listing.json` from a folder of photos that includes the floor plan: reads rooms/sizes/hotspots and the wall layout from the plan (OCR + image analysis), sorts photos into rooms (CLIP), finds borders/watermark/gallery arrows. Runs locally | prototype, scored on one listing |
| `editor/` | Agent-facing editor: fix the unit zone, hotspots, room names/sizes and photo placement; preview at desktop/phone size; validate; export | working, no accounts yet |
| `db/` | Accounts, tours, usage ledger and the free-use / trial / credit / subscription rules, as Postgres (Supabase) migrations with tests. See `docs/entitlements.md` | rules written and tested locally; applied to the `genielist` Supabase project |
| `tests/` | Playwright smoke tests for the three tour modules above | working |
| `samples/king-city/` | A real active listing's photos (JPEG, 6 MB) used by the demos and tests | see note below |

## The app

`web/` (sign in, my tours, new tour) + `editor/` + `template/`, served by its own Cloudflare Worker (`worker/`,
`wrangler.jsonc`). Public tours are at `/t/<slug>`.

Unpublished tours stay on the agent's device (IndexedDB, `web/lib/local.js`), with a backup file to keep or move them.
Publish uploads only the photos the tour uses to a Supabase project of its own, which also holds sign-in, published
tours and the usage rules.

Run it locally with no accounts, using the in-memory stand-in for Supabase (two terminals):

```
node dev/mock-supabase.mjs
wrangler dev --var SUPABASE_URL:http://127.0.0.1:8799 --var SUPABASE_ANON_KEY:local-test
```

The Supabase project is `genielist` (migrations applied, keys in `wrangler.jsonc`). To go live: `wrangler deploy`, then set
the project's Authentication > URL Configuration > Site URL to the Worker address so confirmation emails link back.

## The assistant

A chat bubble on every app page (`web/agent/`, `worker/agent.js`) that runs on GenieList's shared AI key, or a person's own. It
proposes an action; the person approves it; the browser runs it through the same code the buttons use, so plan limits
apply. Every change the app can make needs an action or a written exclusion in `web/agent/actions.js`
(`npm run test:agent` fails otherwise). It stays hidden until it is switched on:

1. apply `db/migrations/0007_agent.sql`
2. `wrangler secret put AGENT_KEY_SECRET` (32 or more random characters; changing it makes everyone re-enter their key)
3. `wrangler secret put SUPABASE_SERVICE_ROLE_KEY` (billing uses the same one)
4. for the shared key, so nobody needs one of their own: apply `db/migrations/0014_shared_ai.sql`, then
   `wrangler secret put SHARED_AI_KEY` with a Google Gemini key. On Google's free plan, set `SHARED_AI_FREE` to `1` (free use may train Google's models);
   remove it once billing is on. Without the key, each person adds their own.

Each plan's messages, photo sorts and dollar ceiling are in `0014_shared_ai.sql`. Everyone together stops at $50 every
30 days; set the `SHARED_AI_MONTHLY_USD` variable to change it. Real costs are in the `ai_usage` table, in millionths of a dollar.

## Demo

A copy with no sign-in and no database, for people to try the flow (`demo/`, `wrangler.demo.jsonc`). Tours and
photos stay in the visitor's browser, so a "published" link only opens on that device. A Feedback button saves notes
to Cloudflare KV.

```
npm run deploy:demo    # publish the demo
npm run feedback       # read what people sent
```

## Try the tour tools on the sample

```
python3 -m http.server 8000        # from the repo root
# tour:    http://localhost:8000/template/
# editor:  http://localhost:8000/editor/        (edits the ingest output)
```

## Decisions so far

- **A floor plan is required.** Photos alone can't give dimensions; ingest stops with `NO_PLAN` instead of guessing.
- **Real photos only.** No generated imagery or generated fly-throughs between photos: MLS and NAR rules (and California
  AB 723) push toward labelled, unaltered images, and invented rooms would be a liability. The generated page says
  rooms, sizes and hotspots were read from the plan by software and photos are unaltered. Have counsel confirm wording.
- **People stay in the loop.** Anything the software is unsure about becomes a task in the editor.

## What's not built

- Taking payment: the free first tour works through the database rules; paid plans and the account screen do not exist.
- Take down, delete and password reset buttons.
- Automatic room reading in the app (`ingest/` is still local only): agents place rooms and sort photos by hand.
- A hosted vision model for captions and photo-to-room mix-ups.
- Crop/mask editing, multi-unit editing, generating a rough layout when there is no plan.
- Website builder, social planner, lead CRM and farming from the product plan.

## Sample data note

`samples/king-city/photos/` are the photos of one real, active listing (agent details replaced with a placeholder),
kept only for testing. They belong to the photographer/brokerage. Replace them with your own or licensed photos before
this repo or any demo built from it is made public or sold.
