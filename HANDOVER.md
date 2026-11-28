# HANDOVER: tincan (game #1: Zip)

> Read this first in any new session. It describes the current state of the code, infrastructure, secrets handling and known gaps.
> **Last updated:** 2026-11-29 (after the "oat & blush" design makeover: can characters, launch art, motion system; commit `d1727b8`, deployed to Vercel production).
> See the **Session protocol** at the end; it is mandatory.

---

## 1. What this is

**tincan** (*"two cans, one string, any distance."*) is a calm, minimal, gently quirky, **mobile-first PWA** for **long-distance couples** to play small games together.

- **One partner per account** ("your person"). Onboarding is built around inviting them.
- **Game #1: "Zip"** (code slug `path`, display name configurable in `src/games/registry.ts`). It's a number-path puzzle: draw one orthogonal line from 1 through every number in order, filling every cell, never crossing walls. Grids are 6×6 or 7×7.
- **Modes:**
  - **Solo:** easy, medium or hard. It also works logged out, with an offline level pack.
  - **1v1 race with your partner:**
    - grid 6×6 or 7×7;
    - difficulty easy, medium, hard, or "mix" (random each round);
    - best-of presets 2/3/5/7/10, or a custom 3–99.
    - Both start on a server-synced 3-2-1. When one finishes, the other may keep going or **Give up**.
    - The round result screen gives score by time, then auto-continues to the next round, then a final summary.
- **Other games:** a "coming soon" card on the portal home. New games plug into `src/games/registry.ts`.
- **Levels:**
  - They are **written by an LLM** (Groq `openai/gpt-oss-120b`, with NVIDIA NIM Nemotron as fallback).
  - A **deterministic TypeScript validator/solver** checks each one, and only uniquely-solvable levels are stored.
  - A scheduler adds **5 per difficulty per day**, spread across 15 slots.
  - An **admin dashboard** (`/admin`) controls generation, the schedule, retention and level deletion.
- **Brand config:** `src/config/brand.ts`. Full design and rationale: `PLAN.md` (about 1,450 lines). Build log and agent ownership: `SPRINTS.md`.
- **Visual design (current, v2):** **`DESIGN.md`**. It overrides PLAN §2.9/§3 wherever they differ. Read it before any UI work: principles, the "oat & blush" palette table, file ownership, and the component contracts (CanBuddy/CanPair, playLaunch, Reveal, AmbientBackground).

## 2. Status (2026-11-29)

| Area | State |
|---|---|
| Puzzle engine (`src/games/path/engine`) | ✅ Done. Validator, pruned DFS solver, rater, uniqueness repair, canonical hash, hints, backbite generator. 56 tests. |
| DB schema, RLS, RPCs (`supabase/migrations/0001–0005`) | ✅ Applied to live Supabase. |
| Auth (username + password, JWT cookies via `@supabase/ssr`), `src/proxy.ts` guards | ✅ Done. |
| LLM level pipeline (`src/server/llm`, `src/server/levels`) | ✅ Done and tested against real Groq and NIM. |
| Scheduler tick + admin dashboard (`src/server/scheduler`, `src/app/admin`) | ✅ Done. Admin pages render and the tick works. Admin Server Action buttons have **not** been clicked through in a browser yet. |
| UI: design system, mobile shell, launch animation, PWA (Serwist), auth screens, board | ✅ Done. |
| **Design makeover v2 ("oat & blush", 2026-11-29)** | ✅ Done and deployed (`d1727b8`). New palette (light, plus the "cocoa night" dark theme). Tin-can **characters** (`CanBuddy`/`CanPair` + `rig.ts`). Launch art that **plays on every cold start** and on login/signup/logout. Reveal entrances and view transitions, ambient backgrounds, a knot-on-a-string tab bar and a tactile UI kit. Every portal, game, match and entry page has been redesigned. Checked with phone-size screenshots in both themes; **not yet tried on real phones**. |
| Portal: onboarding, home, us, history and analytics, settings, solo, offline pack, presence | ✅ Done. API smoke-tested only. |
| Realtime race: setup, invites, lobby, countdown, race, give-up, results, final | ✅ Done. API e2e passed (57 checks). The **UI has not been tested on two real devices yet**; the user is testing it. |
| Unit tests | ✅ 160 passing (16 files). Typecheck and lint clean (lint ignores `.agents/**` and `skills/**`). `next build` passes. |
| Level pool | About 71+ active levels after the seed (23 easy, 23 medium, 25 hard across 6×6 and 7×7; 4 are engine-made fallbacks). It grows by 15 a day. |
| GitHub | ✅ Pushed to `main` at https://github.com/sohammmzzz/ZIP_mp. |
| Vercel production | ✅ Live at https://tincan-rust.vercel.app. |
| CI/CD | ✅ The workflow runs. ⚠️ The deploy step is **skipped until a `VERCEL_TOKEN` repo secret is added**. |

### Known gaps / next steps
1. Add the `VERCEL_TOKEN` GitHub secret so CI deploys automatically.
2. A two-phone test of the race UI: countdown sync, give-up, auto-ready after about 8s, final summary, and the presence dot. Also check that the "strings connected" moment fires live.
3. Click through the admin actions in a browser: pause/resume, run now, a blocked delete, and a retention dry-run.
4. Supabase dashboard settings to confirm:
   - Auth → Email → **"Confirm email" off** (a safety net; signup uses the admin API with `email_confirm: true`);
   - Realtime → **untick "Allow public access"**.
5. **Reduced motion:** ✅ fixed in v2. `AppProviders` reads the in-app "calm" pref, sets `<html data-motion="reduce">` and `MotionConfig reducedMotion="always"`. Use `useCalm()` (`src/components/providers/useCalm.ts`), not `useReducedMotion()`. CSS honours both `data-motion="reduce"` and `"reduced"`.
6. **7×7 easy engine-fallback levels** average about 20 checkpoints. Tune `difficultyParams` in `engine/algo/generate.ts` if needed.
7. **Missed scheduler slots** (no tick before local midnight) are skipped, not caught up.
8. **Web push** for invites is not built; it's optional in `PLAN.md`.
9. **Launch animation (v2):**
   - It plays once per app launch, using the sessionStorage key `tincan:launch:session` set by the pre-paint script in `src/app/layout.tsx`.
   - It skips `/admin`, `/dev`, `/offline` and `/serwist`.
   - `playLaunch('hello'|'goodbye')` from `src/lib/launch.ts` replays it. It resolves once the screen is covered; navigate after that.
   - On a cold start it holds on the logo until `readyState` is complete (capped at 2s).
   - If hydration is later than about 4.2s, the CSS failsafe has already hidden it and it doesn't play.
10. **Hydration warning on /settings (harmless):** one React #418 text-mismatch warning remains. React re-renders that tree on the client and nothing visible changes. The timezone `<select>` list was one cause and is fixed; the other source was not found. Suspects: the can-face toggles or the WearingCan emoji in SettingsScreen.
11. **Can placements:** a bare `Can` without `facing` is front-facing with no string hole. With `facing="right"`, the hole is at x = cx + 0.37·w, y = top + 0.56·h. Art that attaches a string must pass `facing`.
12. **Installed PWAs** get v2 through the update toast. The home-screen icon may need a reinstall to change.
13. **Local uncommitted files (intentional):** `PLAN.md` edits, and the skill folders `.agents/`, `skills/` and `skills-lock.json`.

## 3. Stack & architecture

- **Next.js 16.4 (App Router, TypeScript strict, React 19.3)** is the **whole frontend and backend**: pages, route handlers (`src/app/api/**`), Server Actions (admin), and the scheduler endpoint. There are no separate services and no Supabase Edge Functions.
  - `cacheComponents: true` is on. Pages that read the session or the clock must call `await connection()` first.
  - Route handlers must **not** export `runtime` or `dynamic`; that's a build error with Cache Components.
  - `src/proxy.ts` replaces `middleware.ts` (Next 16).
  - Read `node_modules/next/dist/docs/` before writing Next code (see `AGENTS.md`).
- **Supabase** handles Postgres, Auth and Realtime.
  - **Players log in by username only.** A username is mapped to the synthetic email `{username}@users.tincan.invalid`.
  - **Admin users** use `{username}@admin.users.tincan.invalid`, with `app_metadata.role = 'admin'` and no profile row.
  - **Realtime:**
    - Presence on the private channel `couple:{partnershipId}`;
    - Broadcast on the private channel `match:{id}` (progress, ready, pokes);
    - Postgres Changes on `match-db:{id}` and `invites:{userId}`.
- **The server is authoritative for races.**
  - The `levels` table is unreadable by players.
  - The puzzle is served without its solution, only from `starts_at − 300ms`.
  - Finish paths are validated server-side.
  - `record_finish` stamps `clock_timestamp()`. Hints add `HINT_PENALTY_SECONDS` (15) each.
  - Give-up is only allowed after the opponent finishes.
- **Scoring:**
  - Per round, the fastest scores 1000 and others score `round(1000 × fastest / theirs)`. Give-up or timeout scores 0.
  - The match goes to the highest total. Ties are broken by rounds won, then lower total time, then declared "perfectly matched".
  - All N rounds are played.
- **Browser storage:**
  - `sessionStorage` holds in-match state (`tincan:path:match:{id}`, cleared at match end).
  - `localStorage` holds preferences, logged-out solo bests and seen levels.
  - IndexedDB (`idb-keyval`) holds the offline level pack and the queue of offline solo results.
- **Libraries:** Tailwind v4 tokens in `src/app/globals.css`, Motion (`src/styles/motion.ts`), zustand (match store), zod, `openai` SDK (pointed at Groq and NIM), Serwist (`@serwist/turbopack` plus `esbuild-wasm`, needed on Vercel).

### Key paths
```
src/app/                 pages: / (landing), (auth)/login|signup, join/[code], (app)/{onboarding,home,us,history,settings},
                         games/path (Zip home), games/path/solo, (app)/games/path/{new,match/[id]}, admin/**, offline,
                         manifest.ts, sw.ts + serwist/[path] (service worker), api/**
src/games/path/engine/   pure-TS engine (shared contract in types.ts)
src/games/path/{components,hooks,match}/   Board, usePathInput, useBoardState, SoloGame, match state machine/store/channel
src/server/              server-only: auth guards, llm/, levels/ (gate, pipeline, store), scheduler/ (tick, slots, retention), match/, admin/
src/lib/                 supabase clients (client/server/admin), auth/username, db types & rpc-errors, presence, offline-pack, storage, clock, pwa, haptics
src/components/          ui/, shell/ (AppBar, BottomTabBar, LaunchAnimation, PageTransition, Reveal, AmbientBackground…),
                         brand/ (Can, CanBuddy+CanPair, rig.ts, Logo), pwa/, auth/ (AuthShell, AuthBuddy, FormNote…),
                         match/, portal/ (bits/: CountUp, TugString, sky, cans), providers/ (AppProviders, useCalm)
src/styles/              motion.ts (tokens: ease.out, spring.*, stagger) + per-area CSS: brand, shell, portal, game, entry
                         (imported by src/app/globals.css, which holds the frozen palette tokens)
supabase/migrations/     0001_init, 0002_scheduler, 0003_rls, 0004_functions, 0005_scheduler_defaults
scripts/                 db-migrate, create-admin, seed-levels, llm-probe, tick-local, e2e-match, e2e-portal, gen-icons
tests/unit/              engine, llm, scheduler, match, portal  (vitest)
```

### Main API routes
- **Auth:** `/api/auth/{signup,login,logout,me}` and `/api/admin/login`.
- **Partner:** `/api/partner/{invite,accept,unpair,peek}`.
- **Server time:** `/api/time`.
- **Matches:**
  - `/api/matches` (POST creates a match);
  - `/api/matches/[id]` (GET snapshot);
  - `/api/matches/[id]/{respond,cancel,ready}`.
- **Rounds:** `/api/rounds/[id]/{puzzle,finish,give-up,hint}`.
- **Solo:** `/api/solo/{level,runs,pack}`.
- **Profile:** `/api/profile` (GET/PATCH) and `/api/profile/heartbeat`.
- **Scheduler:** `/api/internal/scheduler/tick` (GET/POST, needs `Authorization: Bearer $CRON_SECRET`, `maxDuration = 300`).

## 4. Level generation pipeline

1. **Guided mode (default):** the engine makes a random Hamiltonian path (backbite). The LLM chooses which steps become checkpoints and which unused edges become walls (picked from a numbered list), as strict JSON. Freeform and mixed modes also exist.
2. **Gate (`src/server/levels/gate.ts`):**
   1. parse and zod-check the output, then check the puzzle shape;
   2. check the claimed solution, or run the solver;
   3. check uniqueness, and run `makeUnique` (adding walls) if needed;
   4. rate difficulty against the band;
   5. check the canonical-hash duplicate.

   On failure, the LLM retries with feedback: Groq 3 tries, then NIM 2 tries, then an optional engine fallback.
3. **Persistence:** accepted levels go into `levels` (codes like `E6-0001`, `M7-0012`, `H6-0003`). Every attempt is logged in `generation_attempts` and every run in `job_runs`.
4. **Scheduler:**
   - **Vercel:** Vercel Schedules calls the tick **every 15 minutes** (`vercel.json`). Hobby-plan jitter is 15 min, so 10 min is rejected.
   - **Locally:** `npx tsx scripts/tick-local.ts --every 10`.
   - **Due slots:** the tick reads `generation_slots` (15 per day, every 96 min from 00:20 UTC, cycling easy/medium/hard and alternating sizes). Each slot runs at most once per day, with manual jobs taking priority.
   - **Rate limits:** it respects `scheduler_config` (frozen, `generation_enabled`, provider order, attempts, `min_seconds_between_calls` = 20, `reasoning_effort` = low, Groq daily token budget 200K × 0.85), per-provider cooldowns, and a 240s time limit per tick.
   - **Housekeeping:** it runs retention once a day and `run_housekeeping()` every tick.
5. **Exact difficulty:** scheduled and seed jobs must hit their exact difficulty bucket. Only manual admin jobs may relabel.
6. **Retention:** never deletes a level referenced by `match_rounds`; it retires it instead.
7. **Measured cost:** Groq guided at low effort is about 1.3K tokens and about 1s per attempt. NIM (`nvidia/nemotron-3-ultra-550b-a55b`) needs reasoning off or a budget; with thinking on it never answers within 4K tokens.

## 5. Environment & secrets (`.env`)

- **Rules:**
  - `.env` is **gitignored** and is the single local source; `.env.example` is the committed template.
  - `.env.local` is created by `vercel link` and holds only `VERCEL_OIDC_TOKEN`; it is also gitignored.
  - `supabase.txt` and `gitthub.txt` are personal notes and are gitignored.
  - **Never print or commit secret values.** To inspect, show names and "set/empty" only.

| Var | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | public | Base URL for invite links and metadata. Locally `http://192.168.1.7:3000` (LAN testing); on Vercel `https://tincan-rust.vercel.app`. **Baked in at build time.** |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | Supabase project `scjrprusaygkxhcfjnug` |
| `SUPABASE_SERVICE_ROLE_KEY` | server secret | `sb_secret_…`. Bypasses RLS; used for levels, the scheduler, admin, and race authority. |
| `DATABASE_URL` | local scripts only | Direct Postgres (`db.scjrprusaygkxhcfjnug.supabase.co:5432`, IPv6). **The password contains `#` and `@`, which must stay URL-encoded.** Used by `db:migrate`; not set on Vercel. |
| `AUTH_EMAIL_DOMAIN` | server | `users.tincan.invalid` |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | local | The admin account (`tincan_admin`) was created with `npm run admin:create`. Log in at `/admin/login`. |
| `GROQ_API_KEY`, `GROQ_MODEL` | server secret | `openai/gpt-oss-120b` |
| `NVIDIA_NIM_API_KEY`, `NVIDIA_MODEL` | server secret | `nvidia/nemotron-3-ultra-550b-a55b`. Note the var name is `NVIDIA_NIM_API_KEY`, not `NVIDIA_API_KEY`. |
| `CRON_SECRET` | server secret | Bearer token for the scheduler tick route. |
| `ROUND_TIME_CAP_SECONDS` (600), `HINT_PENALTY_SECONDS` (15) | server | Game tuning. |
| `GITHUB_TOKEN` | local only | Used to push to GitHub and set Actions secrets via the API. Pass it per command (e.g. `git -c http.extraHeader="Authorization: Basic <base64 x-access-token:TOKEN>" push`). **Never store it in the remote URL or git config.** |

- **On Vercel (production):**
  - All the server and public vars above are set **except** `DATABASE_URL`, `ADMIN_*` and `GITHUB_TOKEN`.
  - Change them with `vercel env add NAME production --force` (pipe the value on stdin), then redeploy so the `NEXT_PUBLIC_*` values rebuild.

## 6. GitHub & CI/CD

- **Repo:** https://github.com/sohammmzzz/ZIP_mp, branch `main`.
  - The remote is `origin`.
  - There is no `gh` CLI on this machine, so use the REST API with `GITHUB_TOKEN`.
  - Commit author: `sohammmmmz <sohamdas1300@gmail.com>`.
- **Workflow `.github/workflows/ci-cd.yml`:** triggered by a push or PR to `main`, plus manual dispatch.
  - **`test` job:** Node 24, `npm ci`, then `typecheck`, `lint`, `test` (vitest).
  - **`deploy` job** (only on `main`, needs `test`): `vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod`. It **skips with a warning if `VERCEL_TOKEN` is missing**.
- **Repo Actions secrets:**
  - `VERCEL_ORG_ID` = `team_85UTuGR5DfKZiYJXTRI76Ram` ✅
  - `VERCEL_PROJECT_ID` = `prj_tyrOxBTj5NUPdHuuQS97IfoZdXeG` ✅
  - `VERCEL_TOKEN` ❌ **still to add**. Create it at vercel.com/account/tokens.
  - Secrets can be set via the API: get the repo public key, seal the value with libsodium (`crypto_box_seal`), then PUT to `/repos/{owner}/{repo}/actions/secrets/{name}`.
- **First run** (#46192177088): both jobs passed, with the deploy skipped because there was no token.

## 7. Vercel

- **Project:** `tincan` under team `soham-das-projects-b8b492ac`.
  - It's linked locally (`.vercel/project.json`, gitignored) and connected to the GitHub repo `sohammmzzz/ZIP_mp`.
  - The Vercel CLI is logged in as `sohammmzzz` (v66).
- **Production URL:** https://tincan-rust.vercel.app.
- **Deploys:**
  - `vercel.json` sets `git.deploymentEnabled: false`, so **Vercel does not auto-deploy on push**. Deploys go through CI after the tests pass, or by hand with `vercel deploy --prod --yes`.
  - **Last production deploy:** 2026-11-29, by hand via the CLI (design v2, commit `d1727b8`), because CI still lacks `VERCEL_TOKEN`.
  - **Schedules:** `scheduler-tick`, `*/15 * * * *`, POST `/api/internal/scheduler/tick`. Vercel sends `CRON_SECRET` as the bearer token.
- **Past deploy issues, now fixed:**
  - **Missing esbuild:** `esbuild-wasm` must be a dependency for Serwist, because Vercel blocks esbuild's postinstall.
  - **Schedule cadence:** the schedule must be at least 15 min apart.
  - **Commit author:** a "commit author doesn't have access" block cleared once the commits existed on GitHub.

## 8. Supabase

- **Project ref:** `scjrprusaygkxhcfjnug`.
- **Migrations:** apply with `npm run db:migrate` (tracked in `public._migrations`; `--dry` lists pending ones). Add new migrations as `supabase/migrations/000N_name.sql`.
- **Key RPCs:**
  - **Player-callable:** `create_partner_invite`, `accept_partner_invite`, `unpair`, `peek_partner_invite`, `create_match`, `respond_match`, `cancel_match`, `set_ready`, `record_give_up`, `server_time`, `username_available`.
  - **Service-role only:** `pick_level`, `start_round`, `record_hint`, `record_finish`, `resolve_round`, `try_scheduler_lock`, `release_scheduler_lock`, `bump_provider_usage`, `run_housekeeping`.
- **View:** `v_match_summary` (security_invoker), used by history.
- **Deleting a player:** deleting a user with matches is blocked by FKs (`matches` doesn't cascade). Delete their matches and partnership rows first; see `scripts/e2e-*.ts`.

## 9. Running locally

```bash
npm install
npm run dev                                   # http://localhost:3000
npx next build && npx next start -H 0.0.0.0 -p 3000   # LAN test on phones: http://192.168.1.7:3000
npx tsx scripts/tick-local.ts --every 10      # local scheduler
npm run typecheck && npm run lint && npm test
npm run levels:seed -- --per-difficulty 20 --provider auto --mode guided --effort low --min-seconds 20 --engine-fallback
npm run llm:probe -- --n 3 --size 6 --d easy --mode guided --provider groq
npx tsx scripts/e2e-match.ts   # API e2e (needs a dev server on :3300)
npx tsx scripts/e2e-portal.ts  # API smoke (needs a dev server on :3400)
```

- **Phones on the LAN:** Windows Firewall may block port 3000. Allow Node, or run this in an admin PowerShell: `New-NetFirewallRule -DisplayName "tincan 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private`.
- **Over plain http on the LAN,** PWA install and offline mode don't work. Use the Vercel https URL for those.
- **Windows notes:** pnpm hit EBUSY lock errors, so the project uses **npm**. Set `git config core.autocrlf false`.

---

## Session protocol (MANDATORY for any assistant working on this repo)

1. **Start of session:** read this file first. Then read `PLAN.md` / `SPRINTS.md` sections only as needed.
2. **Never edit `HANDOVER.md` on your own initiative.** Only update it when the user explicitly says **yes** to the question below.
3. **At the end of EVERY response,** ask the user exactly:
   > **Should I update `HANDOVER.md` with the changes from this session?**
4. If the user says **yes**, update this file to reflect the latest state: status table, known gaps, env, infra, and the "Last updated" date. Then ask the question again at the end of that response.
5. If the user says **no** or doesn't answer, do not update it, and ask the question again at the end of the next response. Repeat this every turn, without exception.
