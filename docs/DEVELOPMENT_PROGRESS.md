# Escapade development progress

## Resume point

- Base: main at 42ce172f0ab227c5ec5bc405a1d3c012e7b395ad.
- Development branch: codex/escapade-development in the linked development worktree.
- Original main was left in place. The three modified tracked files and four untracked application source files were copied to the sibling preserved-local-app folder and verified by SHA-256. Original editor settings and the starter kit remain in the original worktree. No environment files were copied or staged.
- Last closed task: M0.02 dependency inventory. Node 22.12.0 and npm 11.12.0 ran the checks. All 35 installed direct dependencies matched the lockfile after restoring missing packages from a locked, script-disabled npm install.
- Next executable task: finish M0.06 by clearing repository-wide lint failures in focused groups. Then establish a disposable local PostgreSQL/Supabase environment for M0.07 if available at zero additional cost. Continue independent authorization and deterministic-domain tests while that environment is unavailable.

## Verified and partial tasks

| Task | Status and evidence |
|---|---|
| M0.01 | Verified branch, base, dirty status, isolated worktree and recoverable snapshot. |
| M0.02 | Verified 35 direct dependency versions against package-lock.json. A transitive security review remains outstanding. |
| M0.03–M0.05 | Integrated starter-kit documentation, root AGENTS.md, six adapted local skills, 12 role templates and project Codex config. Parsed all 13 TOML files. Codex session discovery and third-party reviews are pending. CI stays as an inactive example. |
| M0.06 | Type check passed after Prisma generation. Webpack production build passed with synthetic loopback settings. Default Turbopack build first failed on remote font fetch and then on a sandboxed worker. Scoped lint passed for the two security slices. Repository-wide lint still fails. |
| M0.07 | No isolated database verified. psql, Docker and Podman were unavailable on PATH. No migration, seed or production database command ran. |
| M0.08 | Verified removal of local password authentication and migration of v0 browser data without restoring an active session. Supabase-to-app user ID mapping, deduplication of persistence and real sign-in verification remain open. |
| M0.09 | Event-ingestion GET and POST now require the configured operator bearer token. Removed the automatic schedule, query credential and browser trigger. Discover refreshes the persisted catalog. Remaining work includes ownership mapping, policy coverage, provider consent and two-user tests. |
| M0.10–M0.12 | Pending. |
| M1–M10 | Pending. |

## Files and verification

- Governance: AGENTS.md, .agents/skills, .codex, .github templates, and starter-kit docs. Current status lives in this record.
- Browser auth: src/lib/store.ts, src/lib/types.ts, src/contexts/AuthContext.tsx, src/lib/auth-service.ts, tests/legacy-auth-storage.test.mjs.
- Ingestion: src/lib/event-ingestion-policy.ts, src/app/api/events/ingest/route.ts, src/app/discover/page.tsx, src/app/api/ai/plan-weekend/route.ts, vercel.json, tests/event-ingestion-policy.test.mjs.
- Build and tests: src/app/layout.tsx now uses the existing stylesheet typography without fetching a Google font at build time. package.json exposes npm test.
- npm test passed two regression tests on synthetic inputs.
- npm run type-check -- --incremental false passed once generated Prisma types were available.
- Scoped ESLint passed for auth context, auth service, store, types, ingestion policy, ingestion route and tests.
- git -c core.whitespace=cr-at-eol diff --check passed.
- No provider activation, deployment or spending. The prior hardcoded cron credential should be retired in any environment that used it.

## Dependencies and risks

Reconcile the preserved local discovery, planner and provider changes before integrating them. Their calendar, seed and Google Places paths remain outside the active development branch. Email-keyed browser data is transitional and still requires a verified identity-based cutover. Cloud AI routing still needs consent and authorization enforcement before release. Full lint, database integration, authentication, cross-user isolation and the M1 journey are outstanding.

## Final verification for this checkpoint

- Final npm run build -- --webpack exited 0. Next.js generated 26 static pages with synthetic loopback settings.
- A temporary server on 127.0.0.1 served the home page. GET and POST /api/events/ingest both returned 401 for an incorrect synthetic bearer token.
- Final npm run lint exited 1 with 53 errors and 30 warnings. No lint rules were disabled.
- Checkpoint commit subject: Establish M0 baseline and harden legacy auth and ingestion.
