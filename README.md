# tincan

*two cans, one string, any distance.*

A calm, mobile-first PWA where long-distance couples play little games together. Game #1 is **Zip** (slug `path`), a number-path puzzle: draw one line from 1 through every number in order, filling every cell, without crossing walls. Play solo, or race your person in best-of-N matches.

- **Stack:** Next.js 16 (App Router, frontend + backend), Supabase (Postgres, Auth, Realtime), Tailwind v4, Motion, Serwist (PWA).
- **Levels:** written by an LLM (Groq `openai/gpt-oss-120b`, NVIDIA NIM Nemotron fallback) and accepted only after a deterministic validator/solver proves they have exactly one solution. A scheduler adds levels through the day; an admin dashboard at `/admin` controls it.
- Design and architecture: [`PLAN.md`](PLAN.md). Build log: [`SPRINTS.md`](SPRINTS.md).

## Local development

```bash
npm install
cp .env.example .env          # fill in the values
npm run db:migrate            # apply supabase/migrations to DATABASE_URL
npm run admin:create -- --username tincan_admin
npm run levels:seed           # 20 levels per difficulty via the LLM pipeline
npm run dev
npx tsx scripts/tick-local.ts --every 10   # run the level scheduler locally
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`.

## CI/CD

`.github/workflows/ci-cd.yml` runs typecheck, lint and unit tests on every push and PR to `main`. On `main`, if they pass, it builds and deploys to Vercel production. Required GitHub secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (deploy is skipped with a warning if the token is missing). Production: https://tincan-rust.vercel.app
