# tincan: sprint board (orchestrated build)

Source of truth for product/tech decisions: `PLAN.md`. This file defines **who owns what** so parallel agents don't collide.

## Ground rules for every agent
- Shared working tree (git). **Only edit files inside your owned paths.** If you need a change elsewhere, note it in your final report instead.
- **Do not run `npm install`.** Installed: next 16.4, react 19.3, tailwind 4, motion, zustand, zod 4, openai, @supabase/ssr, @supabase/supabase-js, idb-keyval, server-only, @serwist/turbopack, serwist, postgres, vitest, tsx, dotenv, @playwright/test. Need another package? List it in your report.
- Before writing Next.js code, read the relevant docs in `node_modules/next/dist/docs/` (Next 16: `proxy.ts` replaces `middleware.ts`; async `cookies()`/`params`).
- Do not commit. The orchestrator merges and commits.
- Do not run `next build` (the orchestrator does). `npx tsc --noEmit -p .` and `npx vitest run <your tests>` are fine. Dev server only on the port you're assigned.
- Env: `.env` already has `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GROQ_API_KEY`, `NVIDIA_NIM_API_KEY` (note this name), `GROQ_MODEL`, `NVIDIA_MODEL`, `CRON_SECRET`, `AUTH_EMAIL_DOMAIN`, `ROUND_TIME_CAP_SECONDS`, `HINT_PENALTY_SECONDS`. `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL` are pending from the user. Never print secret values.
- Shared contracts (read-only unless you own them): `src/games/path/engine/types.ts`, `src/config/brand.ts`, `src/games/registry.ts`, `src/lib/supabase/{client,server,admin}.ts`.

## Sprint 1 (parallel)

| Agent | Owns | Delivers |
|---|---|---|
| **S1-engine** | `src/games/path/engine/**`, `tests/unit/engine/**` | Full engine API in `types.ts` doc comment, exported from `engine/index.ts`; Vitest suite |
| **S1-data** | `supabase/**`, `scripts/db-migrate.ts`, `scripts/create-admin.ts`, `proxy.ts` (repo root or `src/proxy.ts`), `src/app/api/auth/**`, `src/app/api/admin/login/**`, `src/app/api/time/**`, `src/app/api/partner/**`, `src/server/auth/**`, `src/lib/auth/**`, `src/lib/db/**` | Migrations (schema, RLS, RPCs from PLAN §9), migrate script, auth + partner APIs, guards |
| **S1-llm** | `src/server/llm/**`, `src/server/levels/**`, `scripts/llm-probe.ts`, `scripts/seed-levels.ts`, `tests/unit/llm/**` | Groq + NIM providers, prompts, strict schema, gate, pipeline, probe + seed scripts |
| **S1-ui** | `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/manifest.ts`, `src/app/sw.ts`, `src/app/serwist/**`, `src/app/offline/**`, `src/app/(auth)/**`, `src/app/join/**`, `src/app/icon.svg`, `src/app/apple-icon.png`, `public/**`, `src/components/**`, `src/styles/**`, `src/lib/{storage,haptics,clock,pwa}.ts`, `src/games/path/components/**`, `src/games/path/hooks/**`, `next.config.ts` | Design system, mobile shell, PWA, startup animation, auth screens, Board + solo play UI |

## API contracts (Sprint 1 data ↔ ui)
All JSON. Errors: `{ error: string }` with 4xx/5xx.
- `POST /api/auth/signup` `{ username, password, displayName }` → `{ ok: true }` (sets session cookies)
- `POST /api/auth/login` `{ username, password }` → `{ ok: true }`
- `POST /api/auth/logout` → `{ ok: true }`
- `GET /api/auth/me` → `{ user: { id, username, displayName, emoji, timezone } | null, partner: { id, username, displayName, emoji, timezone } | null, partnership: { id, status } | null }`
- `POST /api/partner/invite` → `{ code, url, expiresAt }` (creates/returns your pending invite)
- `POST /api/partner/accept` `{ code }` → `{ ok: true, partner }`
- `POST /api/partner/unpair` → `{ ok: true }`
- `GET /api/time` → `{ now: epochMs, minClientVersion: string }`
- `GET /api/solo/level?size=6|7&d=easy|medium|hard` (Sprint 2) → `{ level: Level (with solution) }`
- `POST /api/solo/runs` (Sprint 2) `{ levelId, timeMs, backtracks, hintsUsed }`

Usernames: `^[a-z0-9_]{3,20}$`, lowercased; synthetic email `${username}@${AUTH_EMAIL_DOMAIN}`.

## Sprint 2 (after Sprint 1 merges)
- **S2-match**: matches/rounds APIs, realtime race UI, round result, countdown, final summary.
- **S2-admin**: scheduler tick route + `vercel.json` schedules, admin dashboard pages and actions, retention.
- **S2-portal**: onboarding, portal home, Zip home, presence, partner invite UX, history & analytics, solo API wiring.

## Sprint 3
Orchestrator: integration, `next build`, unit tests, two-browser e2e, fixes.
