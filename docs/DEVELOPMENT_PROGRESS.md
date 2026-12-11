# Escapade development progress

## Resume point

- Base: main at 42ce172f0ab227c5ec5bc405a1d3c012e7b395ad.
- Development branch: codex/escapade-development in the linked development worktree.
- Original main was left in place. The three modified tracked files and four untracked application source files were copied to the sibling preserved-local-app folder and verified by SHA-256. Original editor settings and the starter kit remain in the original worktree. No environment files were copied or staged.
- Latest verification and resume point are at the end of this record. The foundation table below summarizes early checkpoints and is supplemented by the subsequent evidence.
- M0/M1 release evidence remains incomplete. The local Auth fixture covers two-session app authorization. Deployed sign-in and CI execution remain open. The browser fixture covers onboarding and planner flows. The complete preferences-to-itinerary-to-budget journey and broader accessibility checks remain open.

## Verified and partial tasks

| Task | Status and evidence |
|---|---|
| M0.01 | Verified branch, base, dirty status, isolated worktree and recoverable snapshot. |
| M0.02 | Verified 35 direct dependency versions against package-lock.json. A transitive security review remains outstanding. |
| M0.03–M0.05 | Integrated starter-kit documentation, root AGENTS.md, six adapted local skills, 12 role templates and project Codex config. Parsed all 13 TOML files. Codex session discovery and third-party reviews are pending. CI stays as an inactive example. |
| M0.06 | Verified. Repository-wide lint exited 0 (29 warnings), TypeScript passed and the default Turbopack production build exited 0 outside the Windows sandbox with synthetic loopback settings. |
| M0.07 | Verified on a fresh PostgreSQL 16 loopback cluster. The baseline migration applied, replay reported no pending migrations, both schemas matched Prisma, and a synthetic user and goal survived dump and restore. The test server stopped. Supabase Auth is still unverified. |
| M0.08 | Verified removal of local password authentication and migration of v0 browser data without restoring an active session. Added the nullable, unique authUserId column and verified its local PostgreSQL constraint and restore behavior. Profile and goal routes now use the verified subject mapping. Trusted backfill, deduplication of persistence and real sign-in verification remain open. |
| M0.09 | Event-ingestion GET and POST now require the configured operator bearer token. Removed the automatic schedule, query credential and browser trigger. Discover refreshes the persisted catalog. Remaining work includes ownership mapping, policy coverage, provider consent and two-user tests. |
| M0.10 | Independent planner, recommendation, and budget domain tests exist. Broader boundary review remains open. |
| M0.11–M0.12 | Local verification is repeatable. The hosted CI example is inactive and the foundation release review remains open. |
| M1 | See the subsequent checkpoints for UI, HTTP, and database evidence. M1.12 still needs the complete integrated journey. |
| M2–M10 | Some offline capabilities have local verification. Full milestone verification remains open. |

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

Reconcile the preserved local discovery, planner and provider changes before integrating them. Their calendar, seed and Google Places paths remain outside the active development branch. Email-keyed browser data is transitional and still requires a verified identity-based cutover. Cloud AI routing still needs consent and authorization enforcement before release. Authentication, cross-user isolation and the M1 journey are outstanding. The legacy cloud-provider adapters have no active caller. Current planner calls use the mock regardless of AI_PROVIDER.

## Verification at 13e5124

- Final npm run build -- --webpack exited 0. Next.js generated 26 static pages with synthetic loopback settings.
- A temporary server on 127.0.0.1 served the home page. GET and POST /api/events/ingest both returned 401 for an incorrect synthetic bearer token.
- Final npm run lint exited 1 with 53 errors and 30 warnings. No lint rules were disabled.
- Checkpoint commit subject: Establish M0 baseline and harden legacy auth and ingestion.


## Follow-up checkpoint

- Cleared lint errors through typed catalog and planner payloads, typed errors, JSX text escaping, ES module database scripts and a theme store subscription. No ESLint rule was disabled. Database and AI errors no longer include raw exception messages in public responses.
- Added a planner provider regression. It observed an outbound fetch attempt before the fix and no outbound request after the fix. npm test passed all three tests. The mock remains labeled as mock in API output.
- npm run lint exited 0 with 29 warnings. npm run type-check -- --incremental false exited 0. The default npm run build exited 0 and generated 26 static pages. All three renamed database helpers passed node --check.
- Added prisma/migrations/20261126000100_current_schema_baseline and scripts/verify-local-database.ps1. The first sandboxed run could not connect to loopback and shut down the test cluster. The rerun with host permissions exited 0 and also shut down its cluster.
- No existing database, external provider, production system or paid resource was used.
- Checkpoint: 0da9d17, Verify M0 lint build and isolated PostgreSQL baseline.


## Identity schema checkpoint

- Added prisma/migrations/20261126000200_add_auth_user_mapping. The existing User primary key stays intact. Legacy rows can remain unmapped, and duplicate non-null Supabase subjects are rejected.
- The disposable database fixture applied and replayed both migrations, retained two unmapped rows, rejected duplicate subject assignment, and recovered the mapped subject and owned goal after backup and restore. Both original and restored schemas matched Prisma. No shared database was used.
- The schema checkpoint preceded the route cutover recorded below.
- Checkpoint commit subject: Add verified Supabase subject mapping schema.

## Identity route checkpoint

- Profile reads and writes use the verified subject. Responses omit the subject mapping value.
- Goal routes resolve the application account by subject. The first valid goal creation can provision a confirmed identity. Email conflicts leave existing rows unchanged. Concurrent provisioning converges on the same application ID.
- Goal changes scope the record ID and owner in one database mutation. Missing and non-owned records return the same status.
- The fixture tests persistence and authorization predicates with synthetic identities. HTTP authorization against real Supabase sessions and trusted linking of prior application rows remain outstanding. Existing rows must have a trusted subject mapping before the cutover is enabled in a shared environment.
- Checkpoint commit subject: Resolve profile and goal ownership by verified subject.`nVerification passed: type check, all three unit regressions, scoped ESLint, and the disposable PostgreSQL integration including concurrent provisioning, email collision, and cross-owner update/delete denial.

## Mutation validation checkpoint

- Added pure request parsers for goal create, goal patch and profile patch. The authenticated handlers reject malformed JSON or invalid fields with HTTP 400 before querying or mutating application records.
- Added three unit tests for payload validation, date handling, supported partial updates and exclusion of client ownership fields. npm test passed all six cases and the TypeScript check passed.
- Still open: authenticated HTTP verification, legacy account linking, goal progress invariants under concurrent writes, and versioned API contracts. Next independent task: implement deterministic planning constraints and exercise them with unit tests.

## Catalog recommendation checkpoint

- The home recommendation feed now filters candidates before ranking. It checks the quoted maximum cost against the current USD budget, rejects paid events in another currency, and checks known durations against the user's browser-local availability. Unknown duration is shown as a start-time match only.
- Ties use event start time and ID. Empty event terms no longer match every interest. Two failing-before-change regressions cover hard filters, zero budget and stable ties. All eight unit tests passed.
- Remaining M1.06 work includes explicit scheduling timezone, durable minor-unit budgets, occupied itinerary checks, accessibility and age eligibility, travel and provenance constraints. AI itinerary retrieval remains a separate path and is not covered by these tests.
- Next independent task: implement and integrate deterministic overlap checks in the planner, including an explicit policy for missing durations and adjacent activities.

## Local planner overlap checkpoint

- Manual and catalog adds, including the legacy initializeEvent path, use the same overlap check in the store. The UI keeps the form open and explains a rejected save. The catalog flow records no expense after a rejection.
- The current planner uses wall-clock date and minute fields. Intervals are half-open and can cross midnight. Missing legacy durations use 60 minutes. New activities expose duration, with a known catalog duration used as the initial value. Malformed historical slots remain readable and cannot supply a usable interval.
- npm test passed all eleven cases, type checking passed, and scoped lint returned zero errors with one existing unused-import warning. Tests cover adjacency, cross-midnight overlap, invalid input and store side effects.
- M1.04 remains open for timezone-aware persistence, DST validation, cross-session concurrency and HTTP verification. Continue with persisted scheduling constraints or exact expense calculations independently of the unresolved Supabase HTTP fixture.

## Local USD arithmetic checkpoint

- Budget summaries, planner totals, recommendations, dashboard, AI client context, insights, budget goals and weekend archives now aggregate legacy dollar amounts in integer cents before converting totals for display. Existing numeric records remain readable. Legacy values with fractions of a cent round per entry, with half cents away from zero.
- Budget totals and category subtotals show cents. Thirteen unit tests passed, including two new monetary cases. Type checking and repository lint passed with warnings.
- M1.05 remains open for durable minor-unit records, currency-aware server contracts, and atomic settlement of commitments into expenses. Current browser numeric storage and imported event price representations are transitional.
- Next independent task: prevent double counting when a scheduled catalog cost has already been recorded as an expense, then add durable budget and expense invariants.

## Local planner settlement checkpoint

- Catalog additions record the activity and related expense in one store update. The legacy event initialization path uses the same write. Invalid or overlapping activities do not create an expense. Removing a schedule item preserves the expense ledger entry.
- Planner budget left subtracts recorded spending and unpaid commitments for the visible week using cents. A commitment is settled when its expense ID still points to a ledger entry. Older unlinked catalog expenses remain ambiguous and are left as recorded. No automatic title or amount matching was used.
- Fifteen unit tests passed. The new cases verify one-update persistence, retained expenses on planner removal, and exact handling of settled, unpaid, and over-budget totals.
- Remaining M1.05 work includes durable server-side settlement, consistent weekly expense boundaries and trusted legacy reconciliation. Continue with the persisted ledger and ownership-scoped invariants independently of the real Supabase HTTP fixture.

## Server budget settlement checkpoint

- Added an additive PostgreSQL ledger for currency-scoped periods, commitments, and bigint expenses. Existing BudgetLog data stays in place. Database constraints reject invalid amounts, duplicate settlement, and cross-period commitment links.
- Added the authenticated versioned settlement endpoint and a transaction that checks ownership, validates period bounds, and returns the same expense on identical concurrent retries. Conflicting retries are rejected. The wire amount is a decimal string.
- Three migrations applied and replayed with no drift, and the exact ledger fixture survived dump and restore. Integration verified cross-owner denial, boundary rejection, one expense under concurrent replay, and amounts beyond JavaScript safe integers. All fifteen unit tests, scoped lint, and type checking passed.
- Create/read APIs, planner and budget UI integration, legacy reconciliation and real Supabase HTTP verification remain open. Next independent task: expose owned budget creation and exact balance summaries.

## Budget creation and summary checkpoint

- Added authenticated budget period creation with safe replay for the same period and limit. Added an owner-scoped summary that reads expenses and outstanding commitments in the same database snapshot and exposes exact decimal-string amounts, including negative remaining balances.
- The disposable PostgreSQL integration passed for concurrent creation, conflicting retries, empty budgets, cross-owner denial and exact balances before and after settlement. All fifteen unit tests, scoped lint, and type checking passed.
- Next independent task: expose owned commitment creation and budget discovery, then connect the planner and budget UI. Authenticated HTTP verification and legacy reconciliation remain open.

## Budget discovery and commitments checkpoint

- Added paginated owner-scoped budget discovery and authenticated commitment creation. Operation keys are scoped to a period. Identical concurrent requests return one commitment and conflicting amounts return 409.
- The isolated PostgreSQL integration passed for cross-owner denial, pagination without duplicate rows, exact commitments, budget summaries, and concurrent replay. All fifteen unit tests, scoped lint, and type checking passed.
- Next independent task: integrate server budget discovery, creation, and summaries into the budget UI. Follow with planner commitment and settlement interactions. Real Supabase HTTP verification, reconciliation, and durable planner activity binding remain open.

## Budget UI checkpoint

- Signed-in users can create USD budget periods, browse owned periods, and see exact spent, committed, and remaining balances on the Budget page. Period dates use UTC boundaries. Above-safe-integer values never pass through JavaScript Number in the synced form or formatter.
- Existing browser entries remain usable under Browser budget. No automatic import or account association was added. Other currencies remain readable in exact minor units.
- All seventeen unit tests passed, including exact input and display regressions. Type checking passed. Scoped lint reported zero errors and one preexisting unused import warning.
- Next independent task: connect the planner to the selected synced budget for durable commitments and settlement. Live authenticated UI verification and trusted legacy reconciliation remain open.
- The default production build also passed with synthetic loopback settings.

## Planner ledger UI checkpoint

- Signed-in users can select a browser activity and synced USD period, save the planned cost as a commitment, and record a paid expense with a UTC date. The browser retains the selected period, exact amount, commitment ID, and submitted settlement date so a retry can reuse the same request.
- No automatic browser-budget migration or shared activity record was added. A server commitment survives browser activity removal. Ledger cancellation, recovery when a browser link is lost, and settlement of an actual amount different from the planned amount remain open.
- All eighteen unit tests passed, including local account isolation for ledger links. Type checking passed. Scoped lint returned zero errors and one existing planner import warning. Real authenticated UI testing remains open.
- Next independent task: add server-side listing and cancellation of an owned unsettled commitment, with tests for cancellation racing settlement and a UI recovery path.

## Commitment cancellation checkpoint

- Added authenticated paginated commitment listing and cancellation. The ledger preserves cancelled rows, excludes them from outstanding balances, and refuses to recreate them with the original operation key.
- Cancellation and settlement now lock the same owner-scoped row. The isolated PostgreSQL integration passed cross-owner denial, repeat cancellation, denial of cancellation after payment, cancellation-versus-settlement races, migration replay, schema parity, and restore.
- Type checking, scoped lint and all eighteen unit tests passed. Next independent task: add UI recovery and cancellation for commitments when the originating browser activity is unavailable. Real Supabase HTTP testing remains open.

## Budget commitment recovery UI checkpoint

- The selected synced budget now lists commitments with their exact amount and server status. Owners can cancel an outstanding commitment or record an actual USD expense from this list even when the originating activity is missing. The form allows the actual payment to differ from the estimate.
- A successful mutation refreshes the balance. Conflicts reload commitments and the balance to reconcile concurrent settlement or cancellation. This path uses server data, so it does not require importing a browser activity.
- Remaining work includes a stable shared planner activity identity, reconciliation of stale browser link badges, legacy expense import, and live authenticated UI verification. Next independent task: persist owner-scoped planner activities and enforce overlap under concurrent requests.
- All eighteen unit tests, scoped lint, type checking, and the default production build with synthetic loopback settings passed.

## Durable planner slot creation checkpoint

- Added an owner-scoped planner slot model, an authenticated create route, replay-safe operation IDs, UTC interval validation, and a display timezone. PostgreSQL enforces range validity and exclusion for an owner even when writes arrive concurrently or outside the application service.
- Five migrations applied and replayed, Prisma schema parity and restore passed, and the isolated planner integration verified concurrent overlap rejection, adjacency, different-owner coexistence, retry identity and conflict on changed data. All eighteen unit tests, scoped lint, and type checking passed.
- Next independent task: expose owned planner listing and cancellation, then integrate the planner UI with explicit timezone and DST handling. Existing browser activities and real authenticated HTTP verification remain open. Shared database migration requires btree_gist availability.

## Planner listing and cancellation checkpoint

- Added authenticated chronological listing for bounded planner ranges and idempotent cancellation for owned slots. Cancelled slots release time but keep the original operation key reserved.
- Six migrations applied and replayed. Isolated integration verified foreign cancellation and cursor denial, repeat cancellation, time reuse, replay protection, and pagination. All eighteen unit tests, scoped lint, and type checking passed.
- Next independent task: integrate durable slots into the planner UI with explicit timezone and DST handling. Trusted legacy reconciliation and live authenticated HTTP verification remain open.

## Synced schedule UI checkpoint

- The signed-in planner displays synced slots for the selected device-local week and supports adding and cancelling them. Browser activities stay in their existing planner. The synced form accepts a named timezone and sends the resolved UTC interval.
- Nonexistent local times are rejected. Repeated local times require an explicit occurrence. Duration is elapsed minutes. Tests cover New York gaps and repeats, Lord Howe's half-hour repeat, Kathmandu's offset and invalid local input.
- The form reuses an operation ID for an unchanged retry while mounted. Durable offline replay, shared browser and server activity identity, linkage to synced budgets, and two-user HTTP verification remain open.
- Next independent task: connect synced activities to durable budget commitments, then enforce the same scheduling and spending constraints in itinerary generation.
- All twenty unit tests, type checking, and the default production build passed. Scoped lint returned zero errors and one preexisting planner warning.

## Durable planner and budget linkage checkpoint

- A versioned commitment can now reference an active synced planner slot. The server verifies both owners, requires slot containment within the budget period, and serializes concurrent links. A database partial unique index permits one active commitment per slot while retaining cancellation history.
- Seven migrations applied and replayed with schema parity and restore. The isolated integration passed for cross-owner rejection, concurrent link exclusion, replay and relinking after cancellation. The previous browser-only commitments remain supported.
- Next independent task: expose the durable link in the synced schedule UI. Slot cancellation and financial cancellation remain independent actions. Live authenticated verification and itinerary-wide constraints remain open.
- All twenty unit tests, scoped lint and type checking passed.

## Synced planner budget UI checkpoint

- Synced planner activities now expose a Link budget form that finds covering USD periods and records an exact planned amount with the durable slot ID. The planner list reloads owner-scoped commitment status from the server and displays whether it is outstanding or settled.
- All twenty unit tests, type checking, scoped lint and isolated PostgreSQL verification passed. Integration checked budget projection and isolation in addition to the durable link tests.
- Next independent task: enforce deterministic spending and schedule constraints for itinerary generation. Authenticated browser verification and durable offline replay remain open.

## Deterministic itinerary drafting checkpoint

- Planning-intent requests now return a deterministic draft and render its actual catalog times. The draft rejects unknown prices or duration, paid events in other currencies, overlaps with supplied browser activities, overlaps between candidates, and costs beyond an exact USD cap. The rendered plan no longer uses generated placeholder times or paid fallback suggestions.
- The AI page supplies existing browser activity intervals and preserves catalog duration, currency, and maximum price when furnishing fallback candidates. Repeated browser wall times are conservatively treated as occupied from the earliest possible start to the latest possible end.
- All twenty-two unit tests, type checking and scoped lint passed. Next independent task: use verified owned synced slots and budget state in itinerary drafting, then implement user approval and atomic application. Durable availability, schedule save revalidation, and live Supabase HTTP verification remain open.

## Synced itinerary constraints checkpoint

- Planning drafts now include occupied synced slots resolved from the verified application owner, in addition to supplied browser intervals. The AI page can select an owned USD budget. The server uses its exact balance and narrows event selection to that period within the catalog horizon.
- The budget summary and occupied slots load from one repeatable-read snapshot. Foreign and non-USD budgets are rejected. Overdrawn periods allow only free events.
- All twenty-three unit tests, type checking, scoped lint and isolated PostgreSQL integration passed. The integration checked owner isolation, inactive-slot exclusion and the exact ledger value.
- Next independent task: build explicit draft approval and transactional application with fresh budget and conflict checks. The draft is advisory until that path exists. Live Supabase HTTP verification remains open.

## Itinerary approval checkpoint

- Signed-in users with a synced USD budget can explicitly approve a catalog draft. The server rechecks ownership, event times and current prices, total available funds, and time conflicts. Slots and related commitments commit or roll back together. The budget lock also serializes balance-changing commitment and settlement writes.
- Isolated PostgreSQL tests passed for a foreign budget, rollback on the second overlapping slot, concurrent identical approval, and rejection after budget depletion. All twenty-three unit tests, scoped lint, and type checking passed.
- Live authenticated HTTP verification, durable user availability, offline replay and shared reconciliation remain open. Next independent task: persist availability and use it as a hard drafting and approval constraint.

## Durable availability checkpoint

- Added owner-scoped weekly availability read and replacement APIs, reusing UserAvailability and adding a nullable timezone to User. Existing browser windows and database rows remain intact until explicitly saved.
- Drafts filter by configured availability. Approval reloads availability under the same account lock used by replacement, so an intervening change can reject a stale draft. Local boundaries use conservative handling for skipped and repeated times.
- All twenty-five unit tests, type checking, scoped lint and isolated PostgreSQL migration, replay, and restore passed. PostgreSQL verified account isolation and stale approval rejection after a window change.
- Next independent task: expose the synced availability editor in the planner. Live authenticated workflow verification remains open.

## Synced availability editor checkpoint

- The signed-in planner now loads saved timezone and weekly windows, permits editing or clearing them, and optionally copies browser hours into an unsaved draft. Saving is explicit. A load failure keeps the editor from overwriting existing settings.
- This feature uses account-scoped UI state and the verified availability API. Browser-to-server import is opt-in. Live authenticated UI verification remains open.
- Next independent task: persist durable user preferences and use them in recommendation and itinerary ranking.
- All twenty-five unit tests and type checking passed. Scoped lint reported zero errors and one existing planner warning.

## Durable planner preferences checkpoint

- Added authenticated GET and PUT /api/v1/planner/preferences, with account-owned interests and vibes. The API trims labels, deduplicates case-insensitively, rejects invalid input, and supports explicitly clearing preferences.
- Draft ranking now reads these preferences from the same snapshot as the owner's schedule, availability and budget. Browser preferences remain the fallback while no synced preference record exists.
- All twenty-six unit tests, type checking, scoped lint and isolated PostgreSQL migration, replay and restore passed. Integration verified owner isolation and explicit clearing.
- Next independent task: add preference editing to the signed-in UI and connect persisted preferences to catalog ranking. Live authenticated verification remains open.

## Synced preference editor and catalog ranking checkpoint

- Signed-in users can edit or clear synced interests and vibes in the planner. Copying browser preferences fills an unsaved draft and requires a separate save.
- Home ranking uses saved labels when present, including an explicitly empty set. An absent or unavailable synced record falls back to browser preferences. In-flight requests are cancelled when context changes and completed results are scoped to the signed-in account.
- All twenty-seven unit tests and type checking passed. Scoped lint reported zero errors and six warnings in the existing pages. The recommendation regression checked saved ranking, explicit clearing, and fallback.
- Next independent task: persist owner-scoped custom activities for the M1 discovery and planner flow. Live authenticated UI verification remains open.

## Durable custom catalog checkpoint

- Added authenticated creation and paginated search of private custom activities with exact USD minor units. Existing Activity rows are preserved. Only records created through the custom catalog contract appear in its list.
- Isolated PostgreSQL verified owner isolation, case-insensitive search and category filtering, exact amounts, duplicate retry behavior, and successful migration replay and restore. All twenty-seven unit tests, scoped lint and type checking passed.
- Next independent task: expose private custom activities on Discover and support scheduling them from the planner. Live authenticated HTTP and UI verification remains open.

## Private catalog scheduling UI checkpoint

- Signed-in Discover now lists, searches and creates private catalog activities. A Schedule shortcut opens the existing synced planner with the private activity selected. The synced planner also supports selecting a private activity directly.
- The API verifies ownership, preserves the durable reference, and uses the catalog title. Isolated PostgreSQL verified foreign-activity rejection, title authority, replay, and migration and restore. Estimated catalog cost remains available in Discover and can be linked to a budget separately.
- Next independent task: add synced completion and reflection so an approved or custom slot can be checked off and tracked. Live authenticated HTTP and browser verification remain open.
- All twenty-seven unit tests, type checking, and the default production build passed. Scoped lint reported zero errors and two existing page warnings.

## Synced completion and reflection checkpoint

- Synced planner slots can now be completed after their start and store an optional private reflection. Editing or clearing reflection preserves the original completion timestamp. The list exposes completion status and leaves the private text in the owner-only completion endpoint.
- Slot cancellation cannot overwrite completion. Isolated PostgreSQL verified foreign access denial, early and cancelled completion rejection, note privacy, and migration replay and restore. The first fixture run used the wrong page of a paginated list; narrowing the test range verified the intended record on rerun.
- All twenty-seven unit tests, type checking and scoped lint passed. Live authenticated UI verification remains open. Next independent task: report synced completion in the user's insights and connect it to goal progress without including private reflection text.

## Synced completion insights and goal progress checkpoint

- Insights now shows an owner-scoped 30-day completion count. New check-in goals can explicitly count synced completions. Manual goals keep their existing behavior.
- Goal progress is derived on read starting at its creation instant and stops at its configured UTC deadline. The isolated database caught a legacy timestamp conversion error in the first run; explicit UTC conversion fixed it. The rerun verified deadline filtering, owner isolation, migration replay and restore.
- All twenty-seven unit tests, type checking and scoped lint passed. Live authenticated UI verification remains open. Next independent task: verify the latest integrated journey against a disposable authenticated HTTP fixture.

## Two-session HTTP verification checkpoint

- Added an opt-in disposable HTTP fixture that builds and starts production Next.js on loopback and uses the installed Supabase SSR client with a local Auth protocol stub to establish two synthetic sessions.
- The production HTTP fixture verified owner-scoped private activity, scheduling and replay, exact budget settlement, reflection protection, and synced goal and progress reporting. All migrations, restore, and database integration checks ran successfully in the same fixture. All twenty-seven unit tests and scoped lint also passed.
- Actual Supabase Auth deployment behavior and authenticated browser interactions remain unverified. No production service or credentials were used. Next independent task: add an authenticated browser fixture or continue portable offline sync where it does not depend on the browser fixture.

## Offline planner creation checkpoint

- New synced planner slots queue in IndexedDB by verified subject and operation ID. Reconnection, planner mount, or Retry sync sends the same payload. Accepted writes leave the queue and refresh the schedule. Server conflicts stay visible; transient failures retain the pending request.
- The server refuses a queued request when its original subject differs from the verified session. The two-session production HTTP fixture verified this guard and same-account replay, with migrations and restore passing. The local fetch regression verified pending and conflict classification, and all twenty-eight unit tests and scoped lint passed.
- The queue currently covers creation while the planner is open or reopened. Fresh offline page loading, browser-level IndexedDB verification, conflict resolution, and broader offline mutations remain open. Continue the conflict recovery UI or browser verification.

## Offline planner conflict recovery checkpoint

- Recognized overlap, invalid-slot, and missing private activity rejections offer revision in the planner. The form restores the original local time, timezone, elapsed duration, and selected occurrence. Confirmed rejected entries can also be discarded locally.
- Revision atomically replaces the rejected entry with a new operation for the same account. Uncertain transport or session failures keep their original operation identity. The queue avoids recreating a removed entry when another tab reports an older rejection.
- Unit coverage verifies response handling and restoration of a repeated local time. Browser-level IndexedDB verification and app-shell loading while already offline remain open. Next independent task: verify the queue in an authenticated browser fixture and add a portable offline entry point.
- All twenty-nine unit tests, type checking, and scoped lint passed.

## Offline navigation checkpoint

- Production registers a service worker that uses network-first navigation and a static public fallback during a connection failure. The worker caches only the fallback and excludes API requests. It does not persist account pages or responses.
- The headless Chrome fixture verified the cache contents, navigation to the offline fallback after the loopback app stopped, and recovery after restart. Page-scoped offline emulation did not apply to the worker fetch in the first run. The actual outage rerun passed with production HTTP, PostgreSQL migration and restore. All twenty-nine unit tests and scoped lint passed.
- Next independent task: verify actual IndexedDB enqueue and retry through the authenticated browser UI. The fallback explains reconnection and does not load private planner data from a fresh offline navigation.

## Authenticated browser queue checkpoint

- Headless Chrome completed the actual onboarding UI for two synthetic Auth sessions. With the planner mutation URL blocked, the first session submitted the planner form and persisted a queue entry in real IndexedDB.
- After reconnecting, the second account could neither see nor replay the queued entry. Returning to the first account applied the original operation ID exactly once and cleared the queue. The public offline fallback, production build and HTTP workflow, and isolated database migration and restore also passed.
- The fixture uses local Auth protocol responses. It does not validate a deployed Supabase instance. Next independent task: add offline reads from an account-scoped planner snapshot with explicit freshness and privacy safeguards.

## Open planner offline read checkpoint

- The open planner retains the last loaded schedule for its current account and week in memory. On connection loss it displays the fetch time and hides actions on cached slots. The view expires 15 minutes after the last successful fetch and refreshes on reconnect. Navigating away or changing accounts discards the in-memory view.
- Planner reads from the UI include the expected Auth subject, which the server checks against the verified session. Successful list responses are private and non-cacheable.
- All 29 unit tests, type checking, and scoped lint passed. The production HTTP and Chromium fixture verified the stale view, read-only controls, reconnection, and account isolation. Isolated PostgreSQL migration, replay, schema parity, and restore passed.
- Fresh offline navigation still serves only the public fallback. The snapshot expiry timer has no dedicated browser assertion. Next independent work includes extending versioned offline replay beyond creation.

## Offline cancellation replay checkpoint

- A confirmed planner cancellation can queue from the open planner's offline view. The versioned entry contains a slot identifier and account binding, and replay uses the existing idempotent cancellation operation. The server checks the expected account against the verified session. Completed or missing slots surface a rejection; account mismatch and transient failures retain the request.
- All 30 unit tests, type checking, and scoped lint passed. The production build and two-session HTTP fixture passed. Chromium verified IndexedDB enqueue, account isolation, and replay for both creation and cancellation. Isolated PostgreSQL migration, schema parity, and restore passed. The first integration run stopped on a duplicate browser helper declaration, which was removed before the passing rerun.
- Remaining offline work includes completion and reflection, with stale-write and private draft handling. Fresh offline navigation still shows the public fallback.

## Offline completion and private reflection checkpoint

- An eligible activity in the open offline planner can queue status-only completion. The server binds replay to the verified account, preserves the first completion time, and leaves any saved reflection intact.
- Open reflection drafts remain in editor memory during connection loss and schedule refresh. Closing the editor or leaving the planner discards the draft. Reflection updates from the editor compare the last loaded text against the current server value and surface a conflict on divergent edits.
- All 31 unit tests, type checking, and scoped lint passed. The production HTTP fixture verified stale edit rejection, repeated completion, preservation of saved reflection, and cross-account denial. One browser run exercised the database overlap guard when the fixture tried to seed overlapping slots. The fixture now places its two synthetic slots adjacent to each other.
- The corrected Chromium run verified status-only completion enqueue and replay through the planner. The production build, isolated migration, schema parity, and restore passed. Draft retention during connection loss has no dedicated browser assertion.
- Next independent work includes auditing M0/M1 acceptance evidence against the approved plan, then addressing gaps in the full authenticated weekend journey and keyboard access. Fresh offline navigation still shows the public fallback.

## M1 planner keyboard and reflection verification

- Week navigation has accessible names and announces the selected range. The local activity list names check-in and removal controls and reveals removal on keyboard focus.
- Chromium verified Tab and Enter navigation between weeks and keyboard submission of a synthetic reflection. During a simulated connection loss, the draft remained in the open editor and was absent from the IndexedDB queue. After reconnecting, the saved reflection was verified through the owner API. The first keyboard run timed out because the browser fixture omitted Enter's carriage-return input. It passed after correcting the input.
- All 31 unit tests, scoped lint, the production build and type checks, two-session HTTP, and isolated PostgreSQL migration and restore passed. Repository-wide lint exited successfully with 25 warnings.
- Next executable M1.12 work is to cover persisted preferences and availability, authoritative itinerary approval and replay, and budget outcomes in a single authenticated journey. Full keyboard, screen-reader, and contrast checks remain open. M0.11 still requires an executable CI workflow and hosted verification.

## M1 authenticated itinerary verification

- The two-session production HTTP fixture now verifies persisted private preferences and availability, deterministic drafting from synthetic catalog events, denial of a second account's budget and approval requests, and rejection of a draft after availability changes. A rejected draft leaves commitments unchanged.
- After restoring availability, approval creates the slot and a 725-minor-unit commitment. Identical replay succeeds without duplication. A renewed owner session can read the slot, the second account sees none, and the remaining budget is exactly 8,076 minor units after the earlier settlement and itinerary commitment.
- All 31 unit tests, scoped lint, the production build, two-session HTTP, Chromium planner flows, and isolated PostgreSQL migration and restore passed. This verifies itinerary generation and approval through HTTP using the local Auth fixture. Browser itinerary editing and approval, deployed Auth, and complete M1 acceptance remain open.
- Next executable slice: allow the owner to remove items from a draft before approval, revalidate the selected catalog items on save, and verify the edited workflow with the same fixture.

## M1 edited itinerary approval

- Draft approval now offers a checkbox for each activity, shows the exact selected total, and requires at least one selection. The UI keeps the selection fixed after the first save attempt so retries reuse the same operation ID and selected items. The existing server transaction revalidates the submitted subset against current catalog, availability, budget, and schedule constraints.
- Chromium excluded an item, verified the selected total was $7.25, interrupted approval, then verified the selection stayed fixed and the retry succeeded. The owner API showed the selected slot and exact additional commitment, with the excluded slot absent. All 31 unit tests, scoped lint, the production build and type checks, two-session HTTP, and isolated PostgreSQL migration and restore passed.
- M1 still needs broader browser coverage for the full onboarding-to-budget journey and accessibility. M0.11 remains an independent executable slice. The current CI example uses placeholder action references and obsolete script names, and hosted execution remains unverified.

## M0.11 CI workflow checkpoint

- Replaced the inactive template with a manual verification workflow. It uses read-only repository permissions, full upstream action SHAs, the tested Node version, lockfile installation, and the real lint, type-check, unit, production build, PostgreSQL, HTTP, and Chromium commands. The verifier starts a disposable PostgreSQL cluster with TCP listening limited to loopback and Unix sockets disabled.
- Local YAML parsing and workflow field checks passed. Repository-wide lint passed with 25 warnings, type checking and all 31 unit tests passed. The production build, two-session HTTP, Chromium, and isolated database migration, parity and restore passed on Windows.
- The Ubuntu runner and fresh hosted dependency installation still need verification. The workflow has no scheduled, push, or pull-request trigger. No remote workflow run, push, or branch protection change was made.
- Next independent slice: close an M1 browser acceptance gap by verifying actual persisted budget and goal data through normal UI interactions, then continue the foundation risk review.

## M1 budget and goals browser checkpoint

- Chromium recorded a $7.25 expense against a synced itinerary commitment. The budget showed $19.24 spent, $7.25 committed, and $73.51 remaining. The saved expense persisted after reload. The owner saw a completed synced goal at 1 / 1 check-ins. The second account saw zero spent and committed and had an empty goals list.
- Goals now remounts account-owned state when the authenticated subject changes and labels each goal and its delete action. The fixture checks sequential account navigation, with a dedicated same-page Auth transition assertion still open.
- All 31 unit tests, scoped lint with four existing warnings, the production build and type checks, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed.
- Next independent slice: reconcile the foundation risk register with current evidence and address locally executable gaps, including account-scoped legacy browser persistence. Hosted CI, deployed Auth, and broader accessibility acceptance remain open.

## Auth subject browser storage checkpoint

- New browser data is keyed by the Auth subject. Signing in with the same subject after an email change preserves data. A different subject cannot select that record by presenting the same email. The active subject and active state are kept out of the persisted payload.
- Version 0 and 1 email-keyed accounts migrate to a separate local archive and legacy profile passwords are removed. These records are unavailable in the regular signed-in UI pending a trusted recovery flow. Email alone does not prove ownership of an older browser record.
- All 31 unit tests passed, including both legacy versions, same-email account separation, subject reuse after email changes, and rehydration. Type checking, scoped lint with five existing warnings, production build, local two-account HTTP and Chromium, and isolated database migration and restore passed. The risk register now reflects the local evidence.
- Remaining foundation gates include legacy recovery, deployed Auth, hosted CI, and dependency review. Next independent work can advance purpose-specific AI memory controls without activating external providers.

## M2 planner memory consent checkpoint

- Planner memory defaults off. A signed-in account can enable it, remember short interest labels for deterministic ranking, delete individual items, or revoke consent and remove the account's saved items. Writes and revocation synchronize on the owner row. The memory table has row-level security enabled and the app scopes requests to the verified owner.
- Interests expire for reads after 30 days and are pruned on the next save. Active duplicates reuse the existing item and the owner can save up to 24 active labels. No chat, reflection, or provider content is ingested by this path.
- All 31 unit tests, type checking, scoped lint, the production build, and isolated PostgreSQL migration, parity and restore passed. Two-session HTTP verified default denial, duplicate handling, cross-account isolation, deletion, expiry and revocation. Chromium exercised the opt-in, add and revoke controls before the itinerary journey.
- Next independent M2 work: verify the ranking effect and its removal end to end, and add a local expiry cleanup entry point with a verified retention policy. Hosted execution and provider activation remain separate gates.

## M2 memory ranking and expiry checkpoint

- Two overlapping catalog fixtures verified that a remembered interest changes the owner's deterministic ranking, has no effect for a second account, and stops influencing the owner's next draft after revocation.
- Added a manual expiry cleanup command for the disposable loopback database. The default mode reports a count and `--apply` deletes expired rows. The fixture verified that count mode leaves data intact and apply preserves an active record. A separate check verified that malformed, remote, and wrong-database targets are rejected without exposing the supplied value.
- All 31 unit tests, scoped lint, the production build and type checks, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Hosted cleanup scheduling remains open.
- Next feasible M2 work is to verify the consumer tool approval boundary, including idempotency and permission revalidation. Keep paid and cloud provider activation separate.

## M2 itinerary approval boundary checkpoint

- Approval now uses a 15-minute server-issued draft scoped to the verified owner, budget, and original catalog items. The UI can submit a nonempty subset and carries the expected Auth subject. The server checks selection integrity and revalidates availability, catalog, budget and overlaps before committing slots and commitments.
- The isolated HTTP and database fixtures verified rejection of unissued, expired, altered and cross-account drafts, stale availability rejection, concurrent exact replay, and exact replay after expiry when the saved state still matches. Chromium verified edited approval through the normal UI, including retry.
- All 31 unit tests, scoped lint, the production build and type checks, PostgreSQL migration, schema parity and restore passed. Expired drafts are pruned when the owner requests a new saveable draft. Scheduled cleanup and broader consumer tool coverage remain open.
- Next independent roadmap work can advance M3 calendar interoperability locally, while hosted Auth, provider activation and release stay separate.

## M3 calendar export checkpoint

- The synced planner can download the selected week as an iCalendar file. The server queries the complete owned range up to 1,000 non-cancelled slots. It emits titles, UTC times, and stable opaque event IDs, with private no-store headers. Reflection, budget, and internal IDs stay out of the export.
- All 32 unit tests, type checking, scoped lint, the production build, and isolated PostgreSQL migration and restore passed. HTTP verified authentication, account boundaries and the file contents. Chromium downloaded the actual file into its disposable profile, and the fixture checked it contained a synced slot but omitted its reflection. The first browser run wrote a synthetic file to Downloads. It was moved to verification artifacts and the fixture now sets its own download directory.
- Third-party calendar-client import and synchronization remain unverified. Next independent M3 work can add a bounded local calendar import preview and explicit save.

## M3 calendar import checkpoint

- The synced planner previews .ics files locally. Users explicitly select the timed events to sync. The import supports UTC and unambiguous recognized time zones, with a 256 KiB and 100-event limit. Recurrence, all-day events, and unsupported time formats are skipped. Imports use the existing account-bound queue and repeat the same operation ID for the same calendar UID.
- All 34 unit tests, type checking, scoped lint, the production build, and isolated PostgreSQL migration and restore passed. Chromium verified that a preview writes nothing, a selected event saves, a second import returns the existing slot, and the unselected event stays absent.
- Calendar provider synchronization and broader event semantics remain open. The next independent M3 slice is to gate the planner's existing outbound forecast request and verify privacy-preserving behavior without contacting the live provider.

## M3 forecast permission checkpoint

- Removed the automatic forecast fetch. Weather is disabled unless explicitly enabled at build time. In an enabled build the planner discloses the destination and location source before the user can request a forecast. The adapter rounds both coordinates to one decimal place, omits credentials and referrer information, rejects redirects, and avoids browser caching. Hiding the forecast clears it and aborts an in-flight request.
- All 35 unit tests, type checking, scoped lint, the production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium checked that navigation and reload sent no request, then rendered a synthetic forecast after explicit activation and checked the request options. The initial test run failed to install a document-start stub. The corrected run observes attempted network calls and installs the synthetic response in the planner before the user action.
- Live provider usage remains disabled pending external terms, cost, and regional review. A next independent M3 slice is to check local discovery source provenance and freshness without enabling external ingestion.

## M3 discovery provenance checkpoint

- Added a nullable source-check timestamp without backfilling listing freshness. A successful ingestion upsert records the check alongside the full refreshed listing. Discovery and event details show recent, stale, or unknown evidence. The display marks records older than 24 hours for source confirmation. Public listing and image links require HTTPS without embedded credentials.
- All 37 unit tests, type checking, scoped lint with one existing warning, the production build, Chromium regression coverage, and isolated PostgreSQL migration and restore passed. HTTP verified all three freshness states, suppressed unsafe links and images, and checked the stale-source message in event detail HTML.
- The suite used synthetic catalog data and did not contact the live ingestion providers. Next independent work is to make source freshness a hard constraint for generating and approving saveable itineraries, while keeping discovery available for browsing historical checks.

## M3 itinerary source freshness checkpoint

- Deterministic itinerary drafts require catalog events checked within 24 hours. Client-supplied fallback records cannot enter deterministic drafts. Initial approval locks selected catalog rows and revalidates their freshness, details, budget and availability. Discovery still shows older and unchecked listings with the source status.
- The two-session HTTP fixture verified that stale and unchecked listings are excluded even when they match the request, and that a source check aging out after drafting blocks approval without changing commitments. Restoring a recent check allows approval.
- All 37 unit tests, type checking, scoped lint, the production build, Chromium, and isolated PostgreSQL migration and restore passed with synthetic data. The first unit run failed because a test expected the previous empty-draft message. The assertion was updated for the new copy and passed.
- Next independently executable work can advance M4 finance in the existing exact-money ledger. Live catalog integrations remain gated.

## M4 currency-specific ledger checkpoint

- Synced budget creation, planner commitments, expense settlement and balance displays now use the budget currency's precision. Amount parsing and formatting use integer minor units and avoid conversion across currencies. Existing unrecognized codes remain usable in explicitly labeled raw minor units. Itinerary-generated commitments still require a USD budget.
- All 38 unit tests, type checking, scoped lint, the production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium created a 1,250 JPY budget, linked a 125 JPY slot commitment, and verified settlement left 1,125 JPY. The existing USD workflow also passed.
- Next independent finance work: support idempotent direct expenses that do not settle a commitment. Currency conversion and external financial connections remain separate.

## M4 direct expense checkpoint

- Synced budgets accept direct expenses with an exact amount, an in-period UTC date and optional description. The owner-scoped operation ID returns the same expense on exact retry and rejects changed details. Existing settlement requests continue to work and existing rows retain nullable new fields.
- Chromium verified an interrupted direct expense in a JPY budget, identical retry, and the updated balance. Earlier browser runs exposed duplicate sibling keys that could retain a stale USD form. The passing run verified the selected form currency and exact request path.
- All 38 unit tests, type checking, scoped lint, the production build, and isolated database migration, parity and restore passed. The two-account HTTP fixture verified concurrent idempotency, changed-payload rejection and foreign-budget denial.
- Next independent M4 work is to show and verify paginated expense history, including direct and settled entries.

## M4 expense history checkpoint

- The synced budget shows direct expenses and commitment settlements in its own currency. The owner-scoped API uses a private, indexed cursor ordered by occurrence time and ID. Recording or settling an expense refreshes the visible history.
- HTTP verified exact amounts beyond JavaScript's safe integer range, same-timestamp pagination without duplicates or omissions, and rejection of foreign budgets and cursors. Chromium verified that both entry types appeared after recording a JPY expense. The first HTTP assertion omitted the browser's extra USD settlement. The corrected assertion checks both expected records and derives the total from the fixture's starting history.
- All 38 unit tests, type checking, scoped lint, production build, Chromium, isolated migrations, schema parity, and restore passed. The next M4 slice can add owner-reviewed export of the exact ledger before pursuing shared finance.

## M4 private budget export checkpoint

- The budget owner can review the scope and download a versioned JSON attachment for the selected period. The export uses one database snapshot and exact minor-unit strings. It includes descriptions, cancellation timestamps, and links between expenses and commitments. Account identifiers, operation IDs, and planner references are excluded.
- All 38 unit tests, scoped lint, the production build and type checks, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified foreign-account and session-mismatch denial, linkage, private cache headers, and exact values above JavaScript's safe integer range. Chromium verified the actual JPY ledger file in its isolated download directory.
- Exports exceeding 5,000 rows in either collection return an error without a partial file. Next independent M4 work can establish exact expense allocation for eventual group splitting. External financial services and shared-account authorization remain separate.

## M4 exact expense split checkpoint

- Expense history offers a private equal-split preview for 2–100 people. Integer minor-unit division allocates leftover units across the group while preserving the full amount. The preview is local and transient and leaves the saved ledger intact.
- All 40 unit tests, production build and type checks, scoped lint, HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium checked that a 25 JPY expense split three ways produces one 9 JPY share and two 8 JPY shares with the ledger balance unchanged.
- Saved allocations and shared participation remain open. Next independent work can establish the membership and permission model required before anyone shares an expense or itinerary with another account.

## M5 planning-group membership checkpoint

- Added an internal planning-group model with an owner and invited, active, or revoked membership. Active viewers can read, active editors can read and edit, and only the owner can manage membership. Invitation acceptance binds both the verified account and the invitation instance. Revocation and re-invitation invalidate older invitations.
- All 40 unit tests, type checking, scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. The database fixture covered concurrent acceptance, role separation, revoked access, and row-level security flags on both tables. This checkpoint introduces no new browser surface.
- Next independent work can add transaction-scoped authorization for a private shared itinerary projection. Public discovery, invitation delivery, and user-facing social activation remain gated on operational and protected-account review.

## M5 private itinerary projection checkpoint

- Active editors and owners can publish an explicit snapshot of an owned slot. Members with read access receive only the shared item ID, title, times, and time zone. The group row lock makes the authorization and projection operation atomic with membership changes. Source cancellation hides a slot, and membership revocation retracts that member's projections.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, and isolated PostgreSQL migration and restore passed. The fixture verified scope, idempotent publication, role boundaries, field minimization, cancellation, and revocation. Earlier verifier runs exposed inconsistent synthetic completion data and fixture rows leaking into a planner count assertion. Both fixture issues were corrected.
- The projection is internal. Next independent work can use the same membership boundary for exact shared expense allocations or add invite expiry before interfacing with users. Public social and protected-account activation remain separately gated.
## M5 invitation expiry checkpoint

- Pending invitations now expire after seven days. Retrying an unexpired invitation preserves its deadline and identifier. Reissuing an expired invitation rotates its identifier, and acceptance at the deadline is denied. Legacy pending invitations become revoked during migration and must be reissued. Active memberships remain valid until revoked.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, and isolated PostgreSQL migration, parity and restore passed. The database fixture verified the exact deadline, renewal, rejection of the prior identifier, and clearing the deadline after acceptance.
- Next independent work can persist an exact shared allocation behind the existing group membership boundary. Invitation delivery and public-facing activation remain gated.
## M4/M5 saved group expense allocation checkpoint

- A group owner or editor can save an equal allocation of an owned expense to explicit active participants, including themselves. The split assigns remainder units in stable participant order and preserves the original integer amount. A repeat with the same participant set reuses the allocation.
- A reader sees only their own share, currency, and allocation ID. Removing a participant retracts the allocation in the same transaction. The source ledger stays intact and this path has no payment effect.
- All 40 unit tests, type checking, scoped lint, the production build, local HTTP, and isolated PostgreSQL migration and restore passed. The database fixture verified role and participant boundaries, exact sums beyond JavaScript's safe integer range, replay, and revocation.
- This path remains internal. The next independent roadmap work can establish an isolated M6 inventory-hold model with transaction and expiry checks. Public collaboration, merchant onboarding, and payment processing remain gated.
## M6 inventory hold checkpoint

- Internal inventory records start inactive. Mapped accounts can create ten-minute holds against active inventory. Inventory row locks serialize capacity checks, and exact retries reuse the same hold without extending its expiry. Released and expired holds stop consuming capacity.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, and isolated PostgreSQL migration and restore passed. The database fixture verified two competing requests for one unit, foreign-release denial, repeat release, expiry, and capacity reuse.
- The next independent M6 slice can add explicit hold-to-reservation confirmation and cancellation using synthetic inventory. Merchant onboarding, public availability, and payment processing remain gated.
## M6 internal reservation checkpoint

- An explicit confirmation converts an owned, unexpired hold into a reservation under the inventory lock. Concurrent confirmations reuse the single reservation. A reservation retains stock after the hold deadline, and owner cancellation returns it. Cancelled reservations cannot be reconfirmed.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, and isolated PostgreSQL migration and restore passed. The database fixture verified expired confirmation denial, concurrent replay, continued capacity consumption, foreign cancellation denial, and reuse after cancellation.
- No reservation route or payment integration has been activated. Next independent M6 work can establish exact price snapshots and explicit quote acceptance using the same synthetic inventory.
## M6 exact reservation quote checkpoint

- New holds store an exact currency and total snapshot. Confirmation requires the matching currency and decimal-string total. Inventory repricing affects new holds only. Older rows retain unknown quotes and require an explicitly priced new hold for confirmation.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, and isolated PostgreSQL migration and restore passed. The database fixture verified totals above JavaScript's safe integer range, quantity multiplication, wrong-price and wrong-currency denial, repricing, and exact replay.
- No payment rails or external inventory were activated. Next independent roadmap work can advance M7 device-bound sync authorization and revocation while merchant activation remains gated.
## M7 sync device registry checkpoint

- Added an internal owner-scoped device registry for planner sync. Registration requires a mapped account, issues a random credential once, and stores only a hash. Credentials are valid for 30 days unless revoked. Listings return only active device metadata.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, and isolated database migration and restore passed. The database fixture verified account binding, credential mismatch, the expiry boundary, foreign revocation denial, and immediate denial after owner revocation.
- Existing queues still replay through the account-bound path. Next work needs a device-credential enrollment and replay path plus a migration strategy for existing browser entries.
## M7 browser sync enrollment checkpoint

- When enabled by deployment configuration, queued creation, cancellation and completion require a verified session and registered device cookie. The planner lets an account authorize a browser, see active devices, and revoke them. No credentials are returned to browser JavaScript.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium checked cookie flags, queued an operation, revoked the browser through a second session, and verified reload could not replay it. Explicit re-enrollment replayed the original operation ID exactly once.
- The rollout flag defaults off. Interactive account-authorized requests retain the existing API contract. The device check currently occurs before the mutation, so a request already admitted can finish after revocation. Next independent work is to make authorization and replay atomic with revocation.
## M7 replay and revocation transaction checkpoint

- Device validation and each queued slot mutation now run in one transaction under a shared row lock. Revocation waits for admitted mutations to commit, and subsequent mutations cannot enter after revocation. Interactive routes keep their existing authorization contract.
- All 40 unit tests, type checking, scoped lint, production build, local HTTP, Chromium, and isolated PostgreSQL migration and restore passed. The database fixture verified the row lock rejects a competing exclusive lock, then verified revoked credentials cannot enter a mutation. Chromium verified the device enrollment and queue replay journey.
- Next independent M7 work can add stale-edit protection for synced planner slot revisions, including offline conflict recovery. Deployed device enforcement remains opt-in.
## M7 versioned slot edit checkpoint

- Added owner-scoped slot revision checks at the edit API. Edits require the last observed revision and a separate operation ID. Exact retries of the latest edit return the saved revision. Version conflicts, overlaps, and incompatible commitments are rejected. Queued requests use the same device authorization transaction.
- All 40 unit tests, type checking, scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified revision increments, exact replay, altered retry rejection, cross-account denial, missing-device denial, and database overlap rejection.
- Browser slot editing and offline conflict recovery remain open. The next slice can connect the queue and editor to this revision contract.

## M7 offline slot edit checkpoint

- Synced schedule edits keep the last observed slot revision in the account-scoped browser queue. Replay uses the configured device authorization. When another device has saved a newer revision, the planner shows the rejected request and lets the user review the current activity before explicitly submitting a replacement or discarding the request.
- All 40 unit tests, type checking, scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified offline edit persistence, stale revision rejection without overwriting the server, and successful replay after explicit review.
- Next independent work can advance M8 locale and protected-account foundations. Live protected-user features remain gated.

## M8 locale-aware ledger display checkpoint

- The budget, planner, private activity catalog and itinerary approval views format ledger values using the browser's preferred locales. Monetary values retain their exact minor units, including above the safe integer limit. Form inputs and stored values keep their existing representation.
- All 41 unit tests, type checking, scoped lint and diff whitespace checks passed. Added cases for grouping, negative subunit amounts, zero- and three-decimal currencies, Arabic digits and the unknown-currency fallback.
- Production build, two-account HTTP, isolated PostgreSQL migration and restore, and Chromium passed in a follow-up run. Chromium verified JPY budget workflow under en-US and USD display under de-DE after reloading the same account.
- M8 remains open for broader localization, regional policy and protected-account safeguards. No protected-user features were enabled.

## M8 reservation eligibility checkpoint

- The internal marketplace denies holds and confirmations by default, including retries after eligibility is withdrawn. Owner release and cancellation remain available. Eligibility is server-managed, omitted from profile responses, and excluded from the profile update schema.
- All 41 unit tests, regenerated Prisma client type checking, scoped lint, isolated PostgreSQL migration, schema parity and restore passed. Database fixtures covered unapproved mapped users, policy withdrawal after a hold, and owner cancellation after withdrawal. HTTP and browser checks were not rerun for this slice.
- Protected-account enrollment, guardian verification, and region-specific activation remain open. The next independent safeguard can cover group invitations and discoverability.

## M8 private group eligibility checkpoint

- Private group invitation, membership access and sharing now require separate server-managed eligibility. Withdrawal denies group access, hides the account's published itinerary items from other members, and withholds affected expense shares. Owner membership revocation still supports cleanup.
- All 41 unit tests, regenerated Prisma client type checking, scoped lint, isolated PostgreSQL migration, schema parity and restore passed. Database fixtures verified denial by default, denial at invitation acceptance after withdrawal, and protection of shared itinerary and expense data. HTTP and browser suites were not rerun.
- Guardian verification and regional activation remain gated. Independent work can proceed on the M9 permission-scoped integration contract.

## M9 scoped planner availability checkpoint

- Added an internal versioned PS AIA read contract for planner busy intervals. It requires a current grant from a trusted caller, bound to both the account and consumer, with an explicit scope, date range, expiry and revocation state. It returns only clipped, coalesced UTC intervals. The deterministic planner shares the same owner-scoped occupancy query.
- All 43 unit tests, type checking, scoped lint and diff checks passed. Focused tests verified denial before database access and exact response fields using a synthetic repository fixture. PostgreSQL, HTTP and Chromium were not rerun for this slice.
- External transport, client authentication, durable consent and audit records remain open. The contract has no external route or active integration.

## M9 durable planner availability grants checkpoint

- The internal PS AIA availability path can load an owner- and consumer-bound consent grant from PostgreSQL. Grants have a bounded availability window and lifetime. A read locks the grant through the occupancy query, so revocation waits for admitted reads and prevents later reads.
- All 43 unit tests, regenerated Prisma client type checking, scoped lint, and isolated PostgreSQL migration, schema parity and restore passed. PostgreSQL fixtures verified clipped owner data, foreign-consumer and expired denial, and owner-only revocation. HTTP and Chromium were not rerun.
- External client authentication, consent UI, access auditing and transport remain open. The database functions are internal and no external connector has been activated.

## M9 planner availability access audit checkpoint

- Successful durable-grant reads write the grant ID and access time in the same transaction before returning availability. The internal owner lookup returns the consumer ID and the latest 25 timestamps, including after revocation. Access records cascade when their grant is deleted.
- All 43 unit tests, type checking, scoped lint, isolated PostgreSQL migration and restore, production build and local two-account HTTP passed. Database fixtures verified that denied reads add no records, a foreign account cannot list access, and deleting the grant removes its access records. Chromium was not rerun.
- External client authentication, consent UI, retention operations and transport remain open. Independent M10 release-readiness work can proceed without activating external integrations.

## M10 public readiness probe checkpoint

- The public readiness probe returns only a status field with no-store caching. It checks database connectivity and distinguishes HTTP 200 from 503.
- All 43 unit tests, scoped lint, production build with TypeScript checking, local two-account HTTP, Chromium and isolated PostgreSQL migration and restore passed. The HTTP fixture forced a missing database and then used the isolated database to verify both status codes, the exact response body and cache policy.
- Deployment monitoring, operational ownership and controlled rollout remain open.

## M10 controlled release runbook checkpoint

- Added the release runbook with candidate evidence commands, separate rollout gates, readiness interpretation, stop criteria, and schema-compatible rollback or restore steps.
- Full repository lint exited successfully with 25 warnings and zero errors. Type checking passed. The prior readiness checkpoint supplies local production build, HTTP, Chromium, and isolated database evidence. Hosted CI, deployed Auth, release monitoring and cohort recovery have no execution evidence.

## NFR private reflection export checkpoint

- The synced planner downloads an owner-only JSON file of saved reflections for the displayed week. The API requires a session subject match and sends an uncached attachment with an explicit field projection. Calendar exports continue to exclude private reflections.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified anonymous and mismatched subject denial, account isolation, and exact export fields. Chromium downloaded the file and verified the saved reflection.
- Full account export and deletion workflows remain open.

## NFR synced personal data archive checkpoint

- Added a versioned, owner-only archive and download from the synced planner. It captures the profile, preferences, availability, activities, schedule and reflections, goals, budget ledger, planner memory and saved references from one consistent database snapshot. Exact minor units remain decimal strings. Credential fields are excluded.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified cross-account isolation, exact ledger values and credential-field exclusion. Chromium downloaded and read back the owner's archive.
- Export coverage for remaining legacy, shared and browser-only records, larger archives, and account deletion remain open.

## NFR account deletion request checkpoint

- Added a private owner-scoped API to submit, inspect, and cancel a deletion request. Submission requires explicit confirmation. One request may be pending at a time, matching retries return the existing request, and a cancelled request cannot be reopened by replay.
- All 43 unit tests, type checking, scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. The HTTP fixture verified concurrent replay, cross-account denial, cancellation, and preservation of account data while requests are handled. Chromium was not rerun.
- The user-facing request screen and deletion fulfillment across application data, sign-in identity, and backup retention remain open.

## NFR account deletion request UI checkpoint

- The signed-in planner's Account privacy section lets an owner review the pending state, confirm a new request, or withdraw it. Retries in an open confirmation reuse the original operation ID. API calls are bound to the active account and bypass the offline mutation queue.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified backing out of confirmation, submission, persistence across sessions, account isolation, and withdrawal.
- Actual deletion and retention across application data, sign-in identity and backups still require a fulfillment path. The UI records a request and reports its pending state.

## NFR application account deletion checkpoint

- Added an internal application-data deletion transaction. It requires an exact pending request and matching mapped identity, serializes with withdrawal, removes dependent legacy rows and affected shared allocations, and deletes the account with its cascading records.
- All 43 unit tests, type checking, scoped lint, and isolated PostgreSQL migration and restore passed. The database fixture verified that cancelled and mismatched requests preserve data, and that fulfillment removes the target account and linked records while preserving another account and its ledger. HTTP and Chromium were not rerun.
- Identity-provider deactivation, operator authorization and recovery across systems, backup retention, and browser data removal remain open. No production entry point was activated.

## NFR browser planner queue removal checkpoint

- The synced planner lets a user explicitly discard all pending operations for their account in this browser. The IndexedDB deletion is atomic and account-scoped. Replay rereads entries before sending, and requests already underway can still complete.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified that backing out preserves queued changes, confirmation removes the owner's entries only, and the discarded activity stays absent on the server.
- Browser profile and legacy local data cleanup remain open alongside identity-provider and backup deletion operations.

## NFR browser profile cleanup checkpoint

- Account privacy now clears the active account's browser profile and local planner history after confirmation. Legacy records are eligible for removal only when their email matches the account's verified email. Pending sync operations have their separate discard control.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified that backing out preserves both profiles, confirmation removes the active account's current and legacy records, and the other account's copies remain.
- The action is scoped to the current browser and asks the user to close other Escapade tabs before clearing. Cross-tab coordination, identity-provider fulfillment and backup retention remain open.

## NFR privacy and legacy archive checkpoint

- The personal archive now includes device metadata, PS AIA grants and access times, deletion request dates, and legacy weekends, owned planned activities, and budget history. Device token hashes are excluded. Legacy planned activities require both source records to belong to the account.
- All 43 unit tests, scoped lint, production build with TypeScript checking, local two-account HTTP, and isolated PostgreSQL migration and restore passed. Database fixtures covered consent and access history, owner isolation, deletion history, legacy data, and device-field minimization. Chromium was not rerun.
- Shared and browser-only exports and handling for collections over 1,000 records remain open.

## NFR browser data archive checkpoint

- Account privacy now downloads a browser-generated archive containing the signed-in account's local profile and history, verified-email legacy records, and pending planner changes. The archive excludes profile credential fields and queued account subjects.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium checked the downloaded file for owner data, queued changes, and exclusion of the other account and a synthetic legacy credential.
- Shared server records and oversized server archives remain open.

## NFR shared planner archive checkpoint

- The synced archive now includes owned groups, the account's own membership history, its readable itinerary publications, and its own readable expense shares. Invitation credentials and other members' records are excluded. Eligibility and membership are evaluated in the archive snapshot.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, and isolated PostgreSQL migration and restore passed. The database fixture verified publication isolation, withdrawal of eligibility, exact personal expense shares, and invitation credential exclusion. Chromium was not rerun.
- Handling for collections over 1,000 records remains open.

## NFR oversized personal archive checkpoint

- The synced archive supports numbered downloads of up to 1,000 records per collection. The planner offers numbered downloads after a single-file limit response. Each part uses its own snapshot, so changes between downloads can affect the combined result.
- All 43 unit tests, type checking, scoped lint, production build, two-account HTTP, existing Chromium regressions, and isolated PostgreSQL migration and restore passed. HTTP exported all 1,001 synthetic records across two parts in order and verified invalid part rejection and second-account isolation. The Chromium fixture exercised the ordinary archive download. The numbered-download UI was not exercised directly.

## NFR numbered archive browser verification

- The follow-up Chromium suite used the HTTP fixture's 1,001-record seed to trigger the numbered download controls, downloaded both files, checked the exact 1,000/1 record split and final status, and cleaned up the fixtures.
- Scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. The test-only follow-up did not rerun the unit suite.

## M10 browser response policy checkpoint

- Added application-wide restrictions for framing, document base URLs, plug-in objects and form targets, plus no-referrer and browser capability headers. Removed verbose fetch URL logging. Script and connection restrictions remain open.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium and isolated PostgreSQL migration and restore passed. HTTP asserted the response policies on the login page. The first Chromium run hit a navigation timeout and a fresh run passed.

## M10 production browser connection policy checkpoint

- Production CSP limits browser connections to the site, configured Auth origin, and the forecast origin only for weather-enabled builds. Development hot reload keeps its existing behavior.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP checked the exact configured origins. Chromium observed an enforced connect-src violation and passed the existing synthetic Auth and planner journeys.
- Script policy and deployed-provider verification remain open.

## M10 production script policy checkpoint

- Production CSP allows same-origin scripts and blocks inline event handlers and eval. Inline script blocks remain allowed for Next.js hydration on prerendered pages.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified the directive and Chromium checked that an inline event handler was blocked while the planner exercised normal hydration and interaction.
- A nonce or hash strategy for inline script blocks and deployed-provider verification remain open.

## M10 nonce-based document script policy checkpoint

- Production HTML now uses a per-request CSP nonce for Next.js scripts and is rendered dynamically with private, no-store responses. The static offline document disallows scripts.
- All 43 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium and isolated PostgreSQL migration and restore passed. HTTP checked changing nonces, matching inline script attributes and cache headers. Chromium blocked unapproved inline script and preserved hydration, offline navigation and planner workflows.
- Deployed header preservation and the performance and cost impact of dynamic rendering remain unverified.

## M10 API origin verification checkpoint

- Added an origin check before session handling on unsafe API requests. It uses the canonical application URL when configured. Safe API methods and metadata-free clients retain existing behavior and route authorization.
- All 44 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified mismatched and opaque origins are denied and same-origin writes succeed. Chromium passed the existing authenticated mutations.
- Proxy and canonical URL configuration still require verification in an authorized deployment.

## M3 operator ingestion request boundary checkpoint

- Event ingestion is POST-only and requires the operator bearer token. It validates input before invoking providers and rejects malformed JSON, unsupported fields, and out-of-range inputs. Responses from the POST handler are uncached. Scheduled provider activation remains gated.
- All 45 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified rejection of GET, missing bearer credentials, and malformed authorized input without calling a provider. Chromium was not rerun.

## M3 explicit ingestion provider activation checkpoint

- Removed checked-in fallback credentials from both provider adapters. Operators must explicitly select providers and supply server-side credentials for each selected provider. Invalid or incomplete configurations make no provider calls. Provider requests avoid fetch caching and redirects, and failure logs omit response bodies and fetch exceptions.
- All 46 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified that even valid operator authorization and configured fixture credentials cannot trigger ingestion without an explicit source selection. Chromium and live providers were not exercised.
- Previously committed credential values remain in history. If they are still active, their owners need to revoke or rotate them before activation.

## M3 unknown provider pricing checkpoint

- Provider adapters distinguish missing or invalid prices from verified free events. Deterministic recommendations and itinerary selection require explicit free evidence for a zero-cost event. Discovery, event details, and planner context label unknown prices accordingly.
- The migration clears historic free labels from Eventbrite and Ticketmaster rows with zero cost and no maximum price. It was applied only in disposable PostgreSQL. Previously explicit provider-free rows with this same legacy shape will need a fresh source check to regain the free label.
- All 47 unit tests, production build with TypeScript checking, two-account HTTP, and isolated PostgreSQL migration and restore passed. Scoped lint had no errors and one existing unused-variable warning. Synthetic provider mapping tests exercised unknown, malformed and confirmed zero prices. Live providers and Chromium were not exercised.

## M3 provider timestamp validation checkpoint

- Eventbrite and Ticketmaster records must supply an explicit UTC or offset-bearing start. Invalid calendar dates and invalid or reversed end timestamps are skipped during ingestion. An absent end remains unknown, which preserves discovery while excluding it from timed itinerary selection. Ticketmaster local wall time is no longer interpreted in the host timezone.
- All 48 unit tests, type checking, scoped lint and whitespace checks passed. Synthetic provider fixtures exercised local-only timestamps, invalid dates, reversed intervals, explicit offsets and missing end times. Production build, browser and provider calls were not rerun.
- Previously ingested timestamps remain subject to the existing freshness checks and require a fresh source response for verification under the new rules.

## M3 provider fetch deadline checkpoint

- Eventbrite and Ticketmaster requests now have a 10-second deadline. Provider HTTP failures increment ingestion errors instead of being treated as successful empty catalogs. Failure messages omit provider bodies and credentials.
- All 50 unit tests passed. Mocked fetch tests checked the request options, provider credentials in their expected fields, zero coordinates, response mapping and sanitized HTTP errors. Type checking and scoped lint were also run. No provider, database or browser was contacted for this slice.

## M3 invalid provider timestamp refresh checkpoint

- A provider row whose timestamps fail validation now clears any previous source verification for that same provider and event ID. The listing remains available for reference, while itinerary drafting and approval require a fresh valid check.
- All 50 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, and disposable PostgreSQL migration and restore passed. The database fixture verified that an event with the same external ID at a different provider was unaffected and that repeating the invalidation preserved the listing.
- Chromium and live provider calls were not run for this slice.

## M9 owner availability grant controls checkpoint

- Added an authenticated, uncached account API to list availability grants, inspect recent access timestamps, and revoke a grant. The account can still inspect audit history after revocation.
- All 50 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified listing and access history, mismatched subject and foreign grant denial, and owner revocation.
- Browser controls, grant issuance through explicit user consent, and external client authentication and transport remain open. Chromium was not rerun.

## M9 availability sharing controls checkpoint

- The signed-in planner now displays availability grants and recent access times and prompts the owner before revoking access. Revoked grants remain visible. The controls do not issue new grants.
- All 50 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium and isolated PostgreSQL migration and restore passed. The browser exercised grant history, backing out of revocation, persisted revocation and second-account isolation. The first browser run surfaced a preexisting navigation assertion race, which was corrected before the passing rerun.
- Consent-based grant issuance and authenticated external access remain open.

## M9 consent-based availability grant issuance checkpoint

- The owner API can issue grants after explicit confirmation for an operator-allowlisted consumer. It validates canonical UTC dates, caps the shared window and lifetime, serializes matching retries, and rejects replay of a revoked request. Issuance defaults off.
- All 51 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP checked missing consent, unconfigured consumers, invalid windows, concurrent replay, and revocation replay.
- The confirmation form and external consumer authentication and transport remain open. Chromium was not rerun.

## M9 availability grant consent form checkpoint

- Users can choose an allowlisted consumer, enter the UTC sharing window and expiry, review exactly which busy intervals the grant covers, and explicitly confirm. The UI preserves the confirmation details on a failed response so retries use the same scope.
- All 51 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified editing before confirmation, issuing the approved grant, and persistence after reload.
- External consumer authentication and transport remain open. No external access was enabled.

## M9 authenticated consumer availability transport checkpoint

- Added a default-off server-to-server availability endpoint. It binds a unique hashed credential to an allowlisted consumer, derives the account from the grant, and enforces ownership, grant range, expiry and revocation before returning busy intervals. Successful reads retain the existing transactional audit.
- All 52 unit tests, scoped lint, production build with TypeScript checking, synthetic consumer and two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified disabled behavior, credential binding, foreign and out-of-window denial, minimal data, audit and revoked-grant denial. Chromium was not rerun.
- No external consumer was connected. Deployment authorization, TLS, credential distribution and rotation, and rate-limit verification remain open.

## M9 availability consumer quota checkpoint

- Enabled transport limits an authenticated consumer to 30 requests per database-clock minute across app instances and grants. PostgreSQL admits concurrent requests atomically, and the endpoint returns HTTP 429 with Retry-After on exhaustion.
- All 52 unit tests, scoped lint, production build with TypeScript checking, synthetic consumer and two-account HTTP, and isolated PostgreSQL migration and restore passed. PostgreSQL tests checked concurrent admission through two clients, consumer separation and minute rollover. HTTP checked the 429 response. Chromium was not rerun.
- Deployed TLS and credential operations, perimeter limits for unauthenticated traffic, and production activation remain open.

## M9 availability grant handoff checkpoint

- The planner shows a selectable grant ID for an active, unexpired grant. The release runbook documents grant handoff, credential delivery, rotation and disabling the transport.
- Scoped lint, production build with TypeScript checking, synthetic consumer and two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified that the displayed ID matches the owner's stored grant and that the field disappears after revocation. The unit suite was not rerun for this UI and documentation slice.
- Live credential operations and transport activation remain gated.

## M9 availability access retention rehearsal checkpoint

- Added a disposable-database cleanup command with an explicit UTC cutoff, a read-only preview, and an opt-in apply step. It prunes only access timestamps strictly before the cutoff, leaving grants and revocation records intact. Added an index for cutoff lookups.
- All 52 unit tests, type checking, scoped lint, and isolated PostgreSQL migration and restore passed. The fixture verified refusal of a non-loopback target, preview without deletions, the exact cutoff boundary, and preservation of a revoked grant. HTTP and Chromium were not rerun.
- The production retention period and scheduled execution remain gated.

## M4 exact spending pace checkpoint

- The synced budget shows a period-end estimate based on incurred expenses after at least 24 hours of the active period. The estimate excludes future-dated expenses and outstanding commitments and uses exact integer minor units. It shares a consistent snapshot with the ledger balance.
- All 52 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, and isolated PostgreSQL migration and restore passed. The database fixture verified exact rounding above the safe integer ceiling, future expense exclusion, owner isolation, and period boundaries. HTTP verified the estimate is present for an active budget with spending. Chromium was not rerun.

## M4 spending pace browser verification

- Chromium verified that an expense update produces a visible estimate on the owned USD period and that the estimate is absent for the new JPY period and the other account's empty budget.
- Scoped lint, production build with TypeScript checking, local two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. The test-only follow-up did not rerun the unit suite.

## M4 synced expense categories checkpoint

- Direct expenses accept an optional custom category. The normalized label is included in retries, history and exports. The budget shows up to 25 category totals from the same snapshot as its balances. Existing expenses and settled commitments appear as Uncategorized.
- All 52 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified trimmed labels, invalid and altered replay rejection, and exact aggregate totals above the safe integer limit. Chromium recorded a categorized JPY expense and verified its amount in the category breakdown.
- Editing categories on existing expenses and assigning categories to commitment settlements remain open.

## M4 expense category editing checkpoint

- Owners can revise or clear categories for existing expenses through the history panel. Category revisions detect stale concurrent writes. The migration preserves each direct expense's original category for creation replay, and category changes preserve amounts and commitment links.
- All 52 unit tests, scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified foreign-account denial, exact replay, stale-conflict rejection and pre-edit creation replay. Chromium verified a JPY category edit updates the breakdown without changing spending.
- Categories can be assigned to settled expenses through history. Setting one during the settlement flow remains open.

## M4 commitment settlement categories checkpoint

- Synced budget and planner settlement forms accept an optional expense category. Settlement retries preserve the original category for replay validation, including after the expense category is revised. Existing uncategorized settlements remain supported.
- All 52 unit tests, scoped lint, production build with TypeScript checking, local two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified normalized categories, edits followed by original-request replay, and conflict on an altered retry. Chromium verified the settlement category in the JPY spending breakdown.

## M1.12 budget session-boundary verification

- Chromium verified that entering the budget page without the synthetic Auth cookies redirects to login, that the budget API returns 401, and that restoring the owner's fixture session restores the exact JPY balance. The second fixture account then saw only its own empty budget.
- Scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. This browser check restores fixture cookies directly. The interactive sign-out and sign-in flow remains open.

## M1.12 interactive sign-out and return checkpoint

- Chromium used the account menu and profile sign-out control, verified the protected route redirect and budget API denial, then submitted the actual login form against the local Auth fixture. It verified that onboarding remained complete and the owner's JPY spending balance returned. The account menu now has an accessible name and exposes its expanded state.
- Scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and disposable PostgreSQL migration, parity and restore passed. This verifies browser integration against the synthetic Auth service. Hosted Auth verification and broader accessibility acceptance remain open.

## M1.11 mobile navigation accessibility checkpoint

- Fixed the mobile hamburger so it opens the main navigation at widths below the desktop breakpoint. The control exposes expanded state, opening focuses the current page link, and Escape closes the sidebar and restores focus. Navigation landmarks have distinct labels and active links expose the current page. Removed the nonfunctional notification button from the tab order.
- Chromium at a 390 CSS-pixel viewport verified that closed navigation is hidden, Enter opens it, the current page link receives focus, and Escape closes it and returns focus. Scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Screen-reader and contrast verification remain open.

## M1.11 profile dialog keyboard checkpoint

- Profile settings now use a named native modal dialog. The close button receives initial focus, background controls are inert, and Escape closes the dialog and returns focus to the account menu.
- Scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified initial focus, blocked an attempted background focus change, dismissed the dialog with Escape, and reopened it with Enter before the existing interactive sign-out test. Screen-reader and contrast verification remain open.

## M1.11 shared neutral text contrast checkpoint

- Updated muted text in both themes. On the shared hover background, the contrast ratio rose from 2.25 to 4.74 in light mode and from 2.06 to 4.59 in dark mode.
- All 54 unit tests and scoped lint passed. The two new checks cover primary, secondary and muted text against four shared neutral surfaces in both themes. Component-specific colors, rendered contrast, and screen-reader acceptance remain open. The browser and database suites were not rerun for this token change.

## M1 onboarding keyboard checkpoint

- Vibe, budget style, and interest buttons now expose selected state. Each step focuses its heading on arrival, and the city input has an accessible name.
- Chromium verified Enter selects the Outdoor vibe and focus moves to the heading on each subsequent step for both synthetic accounts. Production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Scoped lint passed with one existing unused-variable warning. Manual screen-reader verification remains open.

## M1 onboarding location privacy checkpoint

- Finishing onboarding keeps the city in the browser profile and no longer sends it to the legacy geocoder. Removed the promise of live events near the entered city. Provider-backed location lookup remains gated.
- Scoped lint, production build with TypeScript checking, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium instrumented fetch during onboarding completion and verified no geocoder requests for either synthetic account.

## M1 profile coordinates and forecast labeling checkpoint

- Editing the city clears stale saved coordinates. Other edits preserve the coordinates. The forecast button and forecast heading identify Detroit when the planner uses its default coordinates.
- All 54 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. The store test verified stale coordinates are absent from persisted profile data. Chromium checked the Detroit fallback with a synthetic weather response. Live weather was not exercised.

## M2 planner memory revocation confirmation checkpoint

- Before the planner turns off memory and permanently clears saved interests, it shows the consequence and offers a way to cancel. Chromium verified cancellation preserves the interest and confirmation removes it and disables memory.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed.

## M2 itinerary approval disclosure checkpoint

- Before approval, each selectable activity shows its start and end with the browser timezone. The approval screen explicitly states that the selected activities will be scheduled and their costs committed in the synced budget.
- Scoped lint, production build, two-account HTTP, Chromium and isolated PostgreSQL migration and restore passed. Chromium verified the displayed time intervals and effect disclosure, then exercised the existing edited approval and exact retry.

## M2 rejected itinerary draft recovery checkpoint

- Definitive approval rejections retire the draft's approval controls and explain how to recover. Uncertain failures keep the selected items locked for an exact retry.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium exercised a draft expired in the disposable database, generated an editable replacement, and saved that replacement after retrying an interrupted request.

## M3 calendar duration import checkpoint

- Timed calendar imports now accept a positive elapsed duration in hours, minutes or seconds when no explicit end is supplied. End times use elapsed time across clock changes. Conflicting ends, overflow and nominal day or week durations remain unsupported.
- All 55 unit tests, scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium exercised selection, save and replay using a duration-based calendar file.

## M3 calendar preview timing checkpoint

- Calendar import preview shows both endpoints with seconds and timezone before the user selects events to save.
- All 56 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. The round-trip test verified exported UTC instants across the repeated fall-back hour and a stable import key across exports. Chromium verified the preview's 30-minute interval, save and idempotent replay.

## M3/M7 calendar import overlap recovery checkpoint

- Chromium imported a timed event whose interval overlapped a synced slot. The server rejected it and the browser kept the request available for revision. Changing its start time and requeuing it saved the revised event at the expected UTC instant, cleared both queue entries, and left the original slot intact.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. This verification exercised the existing workflow without an application code change.

## M3/M7 exact duration during conflict revision

- Revising a rejected import preserves its exact elapsed duration unless the user enters a new one. An unchanged start retains its original precision and selected occurrence.
- Scoped lint and the production build passed after narrowing the revision state to queued creations. Two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium moved a rejected 30-minute, 30-second import and verified the exact saved end time.

## M1 login form accessibility checkpoint

- Associated sign-in and password reset fields with their labels and field errors. The password visibility toggle has an accessible name and is in the keyboard tab order.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium checked the sign-in field labels, toggled password visibility with Enter, and completed returning sign-in. Manual screen-reader and hosted password reset verification remain open.

## M1 sign-up form accessibility checkpoint

- Associated all four registration fields with their labels and validation messages. Both password visibility controls now have accessible names and can be reached with Tab.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified labels, tab order, keyboard activation and the invalid email association. This test submits only an invalid form and does not verify hosted account creation.

## M1 sign-up rate-limit and confirmation checkpoint

- A rate-limit response keeps the user on sign-up, announces the error, and leaves the form available for retry. It no longer triggers automatic password sign-in or presents onboarding after a rejected request.
- Chromium verified the 429 response, no automatic password grant, and the confirmation screen for a successful signup response without a session. The budget API remained unauthorized. Production build, scoped lint, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Real email delivery and link confirmation remain open.

## M1 password recovery checkpoint

- Password recovery now targets an existing reset page. It exchanges the one-time code with the initiating browser's PKCE verifier and holds the recovery session in page memory, separate from normal app authentication. The page removes the code from the URL and sets a no-referrer policy.
- Chromium verified the missing-code state, reset request, successful PKCE exchange, password update, and private budget denial before and after the update. Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Hosted Auth redirect configuration, delivery and sign-in with the new password remain release gates.

## M1 password replacement verification

- The local Auth fixture uses a separate synthetic recovery identity and applies the password update to that identity. After Chromium completes recovery, the fixture rejects the old password and accepts the replacement through the password grant. The two planner accounts retain their fixture credentials and recovery does not create an application session.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Hosted credential replacement and email delivery remain unverified.

## M10 readiness dependency isolation checkpoint

- The public readiness probe bypasses Auth session refresh. Its current database connectivity result remains independent of Auth, even when a monitor sends a valid session cookie.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. The HTTP fixture verified no Auth user request during the cookie-bearing probe, alongside the existing missing-database 503 and healthy 200 checks.

## M0/M10 required browser verification checkpoint

- Added a required-browser mode to the disposable verifier and adopted it in CI and the release runbook. A missing Chromium path fails before database setup. The HTTP-only entry point remains available.
- Verified the missing-executable failure and a successful required-browser run covering the production build, two-account HTTP, Chromium, PostgreSQL migration replay, schema parity, and synthetic restore. Hosted CI remains unverified.

## M0/M10 browser startup failure checkpoint

- The Chromium fixture now distinguishes a failed launch, an early process exit and a DevTools startup timeout. Cleanup skips a process that never started.
- A direct fixture check verified missing executable and early exit errors. Scoped lint and the full local required-browser verifier passed, including production build, two-account HTTP, Chromium and isolated PostgreSQL migration and restore.

## M7/M10 offline fallback policy checkpoint

- The cached offline document now has a dedicated deny-by-default content policy that permits its inline stylesheet. The service worker cache version advances so clients fetch the updated document and policy on activation.
- Scoped lint and required-browser verification passed, including production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore. HTTP and Chromium checked the policy and no-referrer header on the served and cached fallback. Chromium verified that the fallback remains usable during an outage and that normal navigation resumes.

## M5 shared itinerary withdrawal after eligibility loss

- A verified publisher can retract their own shared itinerary item after losing group eligibility. A verified group owner can retract any item in the group. Withdrawal does not restore read or publish access.
- Type checking, scoped lint and isolated PostgreSQL migration and restore passed. The database fixture verified that an ineligible publisher could remove their own item but could not remove another member's item. Restoring eligibility did not bring the withdrawn item back. This remains an internal domain flow.

## M5 member-initiated planning-group departure

- A verified non-owner can leave a private planning group even after losing eligibility. The same transaction revokes membership, retracts the member's itinerary publications, and removes allocations containing their share. The source planner slots and expense ledger remain private and intact.
- Scoped lint, type checking, and disposable PostgreSQL migration and restore passed. The fixture verified itinerary and allocation withdrawal, owner and unverified-account denial, stale invitation rejection, and that eligibility restoration does not rejoin the group. This capability is internal and has no user-facing route yet.

## M5 private planning group creation

- Added an internal creation operation that checks verified owner eligibility under a database lock, validates the group name, and binds replay to the owner and operation ID.
- Scoped lint, type checking, and isolated PostgreSQL migration and restore passed. The database fixture verified eligibility and identity denial, blank-name rejection, concurrent exact replay, and rejection of a changed name under the same operation ID. Public group creation stays gated.

## M5 private group and invitation listing

- Added a bounded internal listing for eligible owners and members, including unexpired invitations visible only to the intended invitee. Owner and active member entries omit invitation credentials.
- Scoped lint, type checking, and isolated PostgreSQL migration and restore passed. The fixture verified owner and invitee projections, outsider denial, expiry at the deadline, active-member token omission, and hiding a group when its owner loses eligibility. The listing has no public endpoint.

## M5 consistent private group pagination

- The internal listing evaluates group eligibility and the caller's membership projection in one repeatable-read snapshot per page.
- Scoped lint, type checking, and isolated PostgreSQL migration and restore passed. The fixture verified two pages of 50 and one group with no omissions or duplicates, and that another account could not use the owner's cursor to see groups. The first run used a group removed earlier in the fixture. The corrected test creates 51 standalone groups.

## M5 gated private group HTTP checkpoint

- Added server-gated private group creation and listing. The flag defaults off. Enabled requests require a verified session and matching subject, and group ownership is derived on the server. No group eligibility setting is exposed.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. HTTP verified flag-off denial, unauthenticated and mismatched-subject denial, eligibility enforcement, exact replay, isolation, and hiding a group after eligibility loss. The group APIs were exercised over HTTP and no group browser UI was added.

## M5 gated invitation acceptance and departure

- The private group API now accepts an invitation only for its intended verified account and requires explicit confirmation to leave a group. Departure remains available to a verified member whose eligibility has been removed.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified wrong-account and wrong-invitation denial, active member listing, confirmation enforcement, departure after loss of eligibility, and rejection of an old invitation after departure. Browser tests were not rerun for these API-only changes.

## M5 gated owner invitation management

- Eligible private group owners can invite an exact account to the viewer or editor role. The invitee alone receives the invitation credential through listing. Owners can revoke pending or active membership after confirmation.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. The fixture now issues invitations through HTTP instead of seeding membership rows. It verifies non-owner denial, exact invitation replay, revocation, renewal with a new credential, and acceptance. Browser tests were not rerun for this API-only change.

## M5 gated private group planner controls

- Eligible signed-in users can create private groups, accept invitations, and confirm departure in the planner. Group creation preserves the operation ID for a retry of the same name. The planner panel remains hidden when the API is disabled or the account has no eligible group controls.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified group creation, invitation acceptance, cancellation of a departure, and confirmed departure. The fixture issued the owner invitation by HTTP. Owner invitation and revocation controls are not yet available in the planner UI.

## M5 private group owner planner controls

- The planner shows eligible users their invitation code. Group owners can invite a viewer or editor by exact code and confirm revocation of an invitation or membership. No user directory or external delivery is involved.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium exercised issuing, revoking, confirming that the invitation disappeared for the recipient, reissuing, accepting, and leaving. The first browser run selected the wrong input after owner controls were added. The corrected test targets the group creation field by name.

## M5 gated private itinerary sharing API

- Private group members can read bounded shared itinerary ranges. Owners and editors can publish a confirmed snapshot of their own synced slot. Authorized publishers and owners can retract publications. The API projects only opaque publication IDs, titles, times and time zones.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified viewer mutation denial, missing confirmation rejection, exact publication replay, minimized member reads, retraction, and read denial after the member leaves. Chromium was not rerun for this API-only change.

## M5 private shared itinerary planner controls

- Members can view the shared itinerary for the selected planner week. Owners and editors can explicitly share a synced activity after seeing what will be copied. Owners can confirm withdrawal in the planner. Editor self-withdrawal is available through the API and remains open in the UI.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified owner publication, viewer visibility and absence of publish controls, owner withdrawal, and the empty itinerary in the viewer's session afterward.

## M5 editor withdrawal in the shared itinerary

- Shared itinerary listings report whether the caller can retract each publication without exposing the source slot or publisher identity. The planner uses this result to let editors withdraw their own publications.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. The database fixture checked different withdrawal permissions for two publications visible to an editor. Chromium verified the editor could share and withdraw their own synced activity.

## M4/M5 gated group expense allocation API

- Eligible group owners and editors can explicitly allocate an owned expense to active participants. Each eligible participant can read only their own exact minor-unit share and currency. The API does not change the source expense or move money.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified confirmation and role boundaries, exact replay, an odd-minor-unit split, minimized responses, and retraction after departure. Chromium was not rerun for this API-only slice.

## M4/M5 private group expense share listing

- Eligible group participants can list their own exact shares without an allocation ID. The listing is paginated and omits amounts or identities of other participants. Allocations with missing or ineligible participants are excluded.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified both participant projections, cursor continuation, hiding an allocation before an ineligible participant leaves, and visibility after departure. Browser tests were not rerun for this API-only change.

## M4/M5 private group expense share panel

- Private group participants can view their own paginated shares in the planner. Amounts use the existing locale-aware exact ledger formatter.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified that an odd split showed a different exact amount for each synthetic account and only one share in each session. The fixture created the split through the API. Creating an allocation from the browser remains open.

## M4/M5 browser group expense allocation

- Synced expense history lets eligible owners and editors choose a private group, enter participant invitation codes, preview exact equal shares, and confirm the allocation. Confirming records the shares without moving money or changing the original expense.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium created an allocation through the browser and verified the two accounts each saw only their own exact share in the planner.

## M4/M5 group expense withdrawal

- Verified source expense owners can explicitly withdraw their group allocation, including after losing group eligibility. Withdrawal removes shared amounts without changing the original expense. Other participants cannot withdraw the allocation.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP covered confirmation, participant denial, owner withdrawal after eligibility loss, preservation of the source amount, and a newly created allocation after withdrawal. Browser controls and distinguishing delayed create retries from intentional reallocation remain open.

## M4/M5 browser group split withdrawal

- The expense shares panel now lets eligible source expense owners confirm withdrawal. The listing reports the caller's permission without exposing the source expense owner or any other participant.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium verified canceling withdrawal, confirming it, and the share disappearing for the other participant. Delayed creation retries remain an open gap.

## M4/M5 prevent replay of withdrawn splits

- The group expense API requires an operation ID. A new protected table records successful operations in the same transaction as allocation. An old operation cannot recreate a withdrawn split, including after a replacement is created. A deliberately new operation can allocate the expense again. The migration adds an empty table without changing existing allocations.
- Prisma client generation, scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration replay, parity, and restore passed. HTTP exercised exact replay and rejection of the old request both before and after reallocation.

## M4/M5 split replay after group rejoining

- The disposable database fixture verifies that a member can rejoin by fresh invitation while an old split operation still cannot restore the allocation retracted on departure. A fresh operation can create a replacement, and the old allocation ID stays unavailable.
- Scoped lint and isolated PostgreSQL migration, replay, schema parity, and restore passed. The fixture also verifies row-level security is enabled on the split operation table. This checkpoint adds database regression coverage.

## M6 gated internal reservation HTTP workflow

- Added a default-off API for holds, exact quote confirmation, release, and cancellation. Verified identity and subject binding apply to each operation. The API uses the existing transactional inventory and eligibility rules and does not activate merchant services or payments.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified default-off and eligibility denial, exact quote above JavaScript's safe integer limit, hold and confirmation replay, explicit confirmation, quote mismatch, foreign cancellation denial, and owner cancellation after loss of eligibility. Browser tests were not rerun for this API-only change.

## M6 owner reservation history

- The gated reservation API now lists the caller's holds and reservations with exact quotes, lifecycle status, and a bounded cursor. Verified owners retain access after eligibility loss. Account and operation identifiers are omitted.
- Scoped lint, production build, two-account HTTP, and isolated PostgreSQL migration and restore passed. HTTP verified held, confirmed, and cancelled status, exact quote recovery, cursor continuation, and isolation. Chromium was not rerun for this API-only change.

## M6 internal reservation planner panel

- The gated planner panel shows owned hold and reservation history with exact quote totals. Owners can review and confirm a quote, release a hold, or cancel a reservation with an explicit confirmation. The panel does not expose public inventory or move money.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium exercised canceling a confirmation, accepting the quote, canceling the reservation, and releasing a newly held place. Holds were created through the fixture API.

## M6 browser-originated internal holds

- Eligible accounts can request a hold by exact internal inventory code and quantity. The request retains the same operation ID when retried with the same inputs. The quote is displayed before a separate confirmation, and no public inventory or payment is available.
- Scoped lint, production build, two-account HTTP, Chromium, and isolated PostgreSQL migration and restore passed. Chromium requested both holds through the planner, confirmed and cancelled the first reservation, and released the second hold using synthetic inventory.

## M6 reservation retry after response loss

- Chromium now simulates losing the response after the server creates a hold. The planner preserves both inputs, retries with the same operation ID, and recovers exactly one hold. The recovered hold can still be confirmed and cancelled.
- Scoped lint and the local production build, two-account HTTP, Chromium, and disposable PostgreSQL replay, schema parity, and restore passed.

## M6 recovery from a closed hold

- The planner preserves the operation ID after a server error. If replay reports that the hold is closed, it refreshes history and waits for an explicit new request before generating a new operation ID.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified the initial commit, replay of the same operation after a simulated server error, the closed response, and a fresh hold with a different operation ID.

## M3 saved event retrieval

- Saved Events resolves exact catalog IDs in bounded batches without the discovery radius or date window. The endpoint returns only upcoming active listings, preserves source warnings and URL sanitization, and marks ID lookup responses private and uncached.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP covered a listing outside the old radius and horizon, exclusion of inactive and missing IDs, duplicate IDs, and rejection of invalid or oversized requests. The Saved Events UI was not exercised in Chromium for this slice.
- A follow-up Chromium run displayed the distant listing from an existing browser profile, removed it using its named action, and verified the empty state after reload. Scoped lint and the full local build, HTTP, Chromium, and disposable PostgreSQL verifier passed.

## M3 bounded nearby discovery requests

- Nearby discovery rejects invalid filter values with HTTP 400 and bounds the result count, date horizon, and radius. Zero latitude and longitude are valid event coordinates. Successful responses carry private, uncached headers.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP covered invalid filters and a valid result at zero latitude and longitude. Chromium was not rerun for this API change.

## M3 exact nearby radius

- Nearby discovery applies the spherical distance filter in PostgreSQL before limiting the chronological results. The query matches across the international date line, includes virtual listings without coordinates, and treats category filters as literal case-insensitive substrings.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP covered earlier candidates outside the circle, a listing across the date line, price and category filters, and a virtual event without coordinates. Chromium was not rerun for this API change.

## M1/M3 geographic consistency for itinerary drafting

- The itinerary API and nearby discovery now share the same catalog radius query. Itinerary drafting rejects invalid coordinates and still applies source freshness, availability, overlap, and budget checks to candidates.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified drafts at zero coordinates and across the date line, along with rejection of invalid coordinates. Chromium was not rerun for this API change.

## M1/M3 itinerary source freshness before the candidate limit

- Itinerary drafting applies the shared 24-hour source freshness rule before limiting catalog candidates. General discovery still returns stale listings with their source status.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. The HTTP fixture placed 150 stale, unchecked, or future-checked listings before a fresh match and verified the draft still selected that match. Chromium was not rerun for this API change.

## M1 itinerary budget window before the candidate limit

- Drafting resolves the owned budget before querying the catalog. The query requires a valid event interval fully inside the draft window before it limits candidates. A catalog failure returns an error for drafting.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified selection of an eligible event preceded by 150 events ending outside the owned budget period. Chromium was not rerun for this API change.

## M1 availability before the itinerary candidate limit

- Drafting now filters catalog results by the account's availability before applying the candidate limit. Drafting and approval share the same local-window conversion, including conservative handling of skipped and repeated daylight-saving boundaries.
- Unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified that 150 earlier events outside the availability window did not hide a valid event. Chromium was not rerun for this API change.

## M1 occupied time before the itinerary candidate limit

- Drafting now excludes conflicts with owned planner slots and supplied busy intervals before applying the catalog limit. Adjacent intervals remain valid.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified selection of an adjacent event after excluding 150 overlapping candidates. Chromium was not rerun for this API change.

## M1 affordability before the itinerary candidate limit

- Drafting filters individual catalog prices against the exact budget before limiting candidates. It uses the upper listed price, excludes paid non-USD listings and fractional-cent prices, and still validates the combined itinerary total in minor units.
- All 56 unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified that 150 earlier ineligible listings did not hide an event priced exactly at the budget limit. Chromium was not rerun for this API change.

## M1 integrated itinerary verification after catalog filtering

- Ran the full local verifier with `-WithBrowser` against code checkpoint `179b12d`. The production build, two-account HTTP suite, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed.
- Chromium generated an editable draft, rejected an expired approval, regenerated the draft, excluded one event, and retried approval after a blocked request. The fixture verified that the selected event and its exact commitment were saved. The run also verified account isolation and offline replay.

## M7 revision-aware queued cancellation

- Planner cancellation replay now requires the observed slot revision. A newer active revision survives the stale cancellation. Older queued cancellations without a revision are held for review, and existing direct non-replay calls can still omit the revision.
- All 56 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Unit tests checked header binding and legacy queue handling. HTTP verified stale, invalid, and foreign cancellation denial and idempotent cancellation at the current revision. Chromium verified the existing offline cancellation flow.

## M7 revision-aware queued completion

- Status-only planner completion replay now checks the observed slot revision in the update. A stale action leaves the newer activity untouched, and legacy queue entries without a revision stay visible for review. Direct status-only requests can still omit the revision.
- All 56 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified stale completion rejection and same-revision retry. Chromium verified the existing offline completion flow.

## M7 browser recovery after stale queued actions

- Chromium now queues cancellation and completion offline, revises the corresponding slot through a separate HTTP session, and verifies the stale actions leave the server state intact. It then discards the rejected requests and confirms the actions against the refreshed slots.
- Scoped lint and the full local verifier passed, including the production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore.

## M3 all-day calendar import

- Calendar preview supports DATE-valued events as whole-day planner intervals in the browser's time zone. It shows the zone before selection, uses an exclusive end date, and defaults an omitted end date to the next local midnight. Recurrence and all-day durations remain unsupported.
- All 57 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Unit tests covered the 25-hour fall-back day, multi-day events, and malformed or mixed value types. Chromium verified the preview and persisted exact interval.

## M3 calendar import for timed events without a zone

- Calendar import uses the browser's time zone for timed values that have no UTC marker or zone identifier. The preview labels the interpreted zone before saving and skips ambiguous or nonexistent local times.
- All 58 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified the zone label and exact saved interval. Unit tests covered fall-back ambiguity, a spring-forward gap, and an unrecognized zone identifier.

## M3 calendar day and week durations

- Calendar import accepts whole days and weeks for all-day events and applies calendar days before elapsed time for timed events. It skips invalid durations, ambiguous boundaries, and events specifying both an end and a duration.
- All 59 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Unit tests verified daylight-saving boundaries and invalid duration forms. Chromium imported a two-day all-day event and verified its stored interval matched the preview.

## M3 explicit calendar recurrence dates

- Calendar import supports explicit additions and exclusions with `RDATE` and `EXDATE`. The preview selects occurrences independently, preserves the original event UID’s replay behavior, and gives added occurrences stable operation IDs. Rule-based series and series containing individual overrides remain unsupported.
- All 61 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Unit tests covered exclusions, duplicate dates, stable IDs, expansion limits, and daylight-saving boundaries. Chromium saved two occurrences independently and verified distinct operation IDs.

## M3 bounded daily and weekly calendar rules

- Calendar import expands daily and weekly rules with an interval and either a count or inclusive end date. It preserves local start times across daylight-saving changes, applies exclusions after generating dates, and caps expansion at 100 dates.
- All 62 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium saved two daily occurrences separately. Other rule fields and frequencies and individual overrides remain unsupported.

## M3 calendar recurrence on selected weekdays

- Weekly imports accept multiple weekdays and an explicit week start. The count and interval follow the configured week start, and the initial event must match a selected weekday.
- All 10 focused calendar import tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Unit tests covered alternative week starts with a two-week interval. Chromium persisted two independently selected weekday occurrences.

## M3 calendar recurrence by day of month

- Monthly rules repeat on the start date’s day of the month. Months missing that day do not consume the occurrence count. The existing interval, inclusive end date, and preview limits apply.
- All 64 unit tests, scoped lint, and TypeScript checking passed. The regression checks a January 31 series with count and inclusive end-date limits. Chromium and PostgreSQL were not rerun for this parser change.

## M3 yearly calendar recurrence

- Yearly rules preserve the original month and day. Missing dates are skipped without consuming the count, including February 29 in non-leap century years.
- All 65 unit tests, scoped lint, and TypeScript checking passed. The regression covers the 2100 century exception, an inclusive end date, and the duration of an all-day occurrence. Chromium and PostgreSQL were not rerun for this parser change.

## M3 recurring calendar starts at daylight-saving transitions

- A generated occurrence with a missing or ambiguous local start is skipped. Other occurrences remain importable, and a skipped start does not consume the count.
- All 66 unit tests, scoped lint, TypeScript checking, the production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Unit tests covered both clock transitions, and Chromium reran the calendar import workflow.

## M3 monthly calendar rules with selected dates

- Monthly rules accept positive and negative day-of-month lists, including the last day of each month. Occurrences are chronological, duplicate dates count once, and the original event must match the list.
- All 67 unit tests, scoped lint, and TypeScript checking passed. Parser tests covered February, repeated targets, zero, and a start date outside the list. Chromium and PostgreSQL were not rerun for this parser change.

## M3 monthly calendar rules on weekdays

- Monthly rules accept ordinary and ordinal weekdays, including the second Tuesday and last Friday. When day-of-month and weekday filters are both present, an occurrence must satisfy both.
- All 68 unit tests, scoped lint, and TypeScript checking passed. Tests covered positive and negative weekday ordinals and the intersection with dates. Chromium and PostgreSQL were not rerun for this parser change.

## M3 positions in monthly calendar rules

- Monthly rules accept positive and negative positions in the filtered result set, supporting schedules such as the first and last weekday. Positions require an explicit weekday or month-day filter.
- All 69 unit tests, scoped lint, and TypeScript checking passed. The regression verifies first and last weekdays in chronological order and rejection of a position without a filter. Chromium and PostgreSQL were not rerun for this parser change.
- Follow-up browser verification imported the first weekday of two consecutive months and saved each occurrence separately. Scoped lint and the full production build, two-account HTTP, Chromium, and disposable PostgreSQL verifier passed.

## M1/M10 mobile navigation and settings accessibility tree

- Chromium’s accessibility tree exposes the mobile navigation control and its expanded state. It exposes the named navigation only while open. The settings dialog and close control are named, and the background account control is absent from the tree until dismissal.
- Scoped lint and the full local verifier passed, including the production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore. Manual screen-reader verification remains open.

## M1/M10 rendered planner contrast

- Primary buttons use a dark foreground on the brighter dark-theme button backgrounds. Chromium checks the rendered synced schedule heading, secondary text, and primary action against a 4.5:1 threshold in both themes.
- Contrast unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. The initial browser run sampled a theme transition mid-animation. The corrected test waits for the rendered colors to settle. Other components and manual accessibility acceptance remain open.

## M1/M10 planner status text contrast

- Planner budget status, form validation, and synced error text use theme-specific foreground colors. The contrast unit tests cover both status colors over four neutral surfaces, and Chromium measures the rendered timezone validation error at 4.5:1 or better in both themes.
- Contrast unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Application-wide status and manual accessibility acceptance remain open.

## M1/M10 shared status text and notifications

- Shared error and success foregrounds now apply across budget, discovery, profile, saved events, goals, and other surfaces using the semantic classes. Toasts use the active theme’s surface, announce messages by priority, and expose a named dismissal control.
- Scoped lint exited zero with 14 existing warnings. Production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified that a saved-event removal produces a status message with a named dismissal control and a dark-theme toast surface. Manual screen-reader and component-by-component contrast acceptance remain open.

## M1/M10 secondary action contrast and keyboard focus

- Added the shared secondary-button styling used by the planner and other workflows. Enabled controls have a visible border and focus outline, and the styled controls have a 32-pixel minimum height.
- Contrast unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium checked the planner secondary action at 4.5:1 in both themes and verified its keyboard outline and height. Other controls and manual accessibility acceptance remain open.

## M0–M10 milestone evidence inventory

- Updated project status with evidence and open requirements for each milestone. The review identified a distinct FR-04 gap in travel-time feasibility. Current itinerary checks validate availability, overlap, price, and freshness, with no travel-time calculation.
- Verified all 11 milestone rows and 14 relative documentation links, including their section anchors. This was a documentation update.

## M1/M3 local catalog travel feasibility

- Drafting and approval use the same deterministic estimate between selected physical events with known coordinates. Venues within 0.1 miles need no additional gap. Longer distances use straight-line mileage at 25 miles per hour, rounded up to the minute, plus ten minutes. Drafts disclose the estimate. Route-aware travel and travel involving existing slots remain open.
- All 72 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified exclusion of an infeasible event and rejection at approval when changed venue coordinates invalidated a previously feasible draft.

## M1/M3 travel around existing catalog activities

- Drafting and approval now consider the current locations of catalog events linked to the same account's active planner slots through itinerary approval. Cancelled slots and virtual events do not supply travel stops. Standalone slots still have no venue data.
- All 72 unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified a candidate could become infeasible after adding an earlier venue stop, and approval rejected the previously generated draft. Chromium was not rerun for this server-only change.

## M1/M3 travel feasibility when moving a saved activity

- Schedule edits recheck the estimated travel gap between a catalog-linked activity and other owned catalog venues. A conflicting edit preserves the original revision. The queue explains the travel conflict and supports reviewing the rejected edit. The check serializes with itinerary approvals for the same account.
- All 72 unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified an infeasible non-overlapping edit is rejected and a wider gap saves. Chromium was not rerun for this change.
- Follow-up Chromium verification covered the travel rejection message, unchanged revision, explicit review, a successful corrected edit, and queue cleanup. The first fixture used venues far from existing test activities, so both edits were infeasible. The corrected fixture uses venues in the same region. Scoped lint and the full local verifier passed.

## M1/M3 explicit planner catalog associations

- Planner slots now have an optional catalog association. Approval writes it directly, and travel checks read the relation independently of budget commitments. The additive migration backfills unambiguous associations from same-account itinerary commitments and preserves slots when catalog records are removed.
- All 72 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP checked that a newly approved slot returns the catalog ID. The migration ran from an empty database, so a populated pre-migration backfill still needs a targeted rehearsal. Discover and Saved Events still need a synced save path.

## M1/M3 synced catalog save from discovery and saved events

- Signed-in users can save a listing at its published time with its catalog venue. The server validates the current listing and checks schedule and estimated travel conflicts. The save creates no budget commitment. A stable operation ID deduplicates repeated saves of the same listing and interval. The editable browser-only action remains available.
- All 72 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium saved the same listing twice and verified one slot with the exact dates and venue link. The first browser run inherited blocked planner networking from an earlier offline scenario. The passing rerun restores networking for this save. The synced action currently needs a connection.

## M0/M3 populated catalog-link migration rehearsal

- The local database verifier now applies the actual catalog-link migration to populated temporary tables representing the prior schema. It confirms the same-account link is recovered, foreign, ambiguous, absent, and manually generated references are ignored, and deleting a listing preserves its slot while clearing its link.
- The disposable PostgreSQL verifier exited zero, including all 39 migrations, the populated rehearsal, schema parity, and restore. The rehearsal uses synthetic records and rolls back. HTTP and Chromium were not rerun for this database fixture change.

## M3/M7 catalog saves through the offline planner queue

- An unavailable catalog save is stored in the account-bound planner queue with the same operation ID, listing ID, and published interval. Opening the planner online replays the save through the existing device authorization. A rejected listing remains visible for review or dismissal without offering to turn it into a different activity.
- All 73 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified no server slot while the endpoint was blocked, then replay and an online retry producing one venue-linked slot.

## M1/M3 accessible catalog save dialog

- The shared catalog save dialog uses native modality and names its controls. Focus starts on Close listing, background controls stay inert, and Escape restores focus to the listing trigger.
- Scoped lint and the full local verifier passed. Chromium checked the dialog name, form labels, keyboard opening and dismissal, plus the existing offline and online save flow. Manual screen-reader verification remains open.

## M8 locale-aware planner dates and times

- The planner displays the week range, weekday labels, day numbers, and clock times using the browser’s preferred locales. The Gregorian schedule dates and Monday week boundary are preserved, and date form values remain machine-readable.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified the German week range alongside the existing exact currency display. Translation and regional week-start behavior remain open.

## M8 configurable planner week start

- The planner lets users select any weekday as the start of the week. The choice is stored in this browser, defaults to Monday, and drives both the displayed week and the synced schedule range. Weekday options use the browser’s language.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified the German Sunday label, the Sunday-aligned week, and persistence after reload.

## M3/M8 forecast temperature units

- The planner forecast can switch between Fahrenheit and Celsius using the same loaded response. It uses the browser’s number formatting and labels the unit. Fahrenheit remains the initial display on each planner visit.
- Scoped lint and the full local verifier passed. Chromium checked 50°F and 10°C for the same synthetic response and verified the switch did not send another weather request.

## M9 paginated owner availability access history

- Owners can load older access records in pages of 25, including for revoked grants. Continuation cursors are scoped to the account and grant. Timestamps with the same value are ordered using the record ID so they are neither skipped nor repeated.
- All 73 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP verified tied timestamps and foreign-account denial. Chromium loaded both pages through Availability sharing.

## M9 synthetic credential rotation rehearsal

- The local production HTTP fixture rotates one synthetic consumer credential by replacing its digest and restarting the local app. The original credential is rejected, the replacement reads the same owned grant, and the audit records only successful reads. Revocation and quota enforcement continue to apply.
- Scoped lint, production build, two-account and consumer HTTP, and disposable PostgreSQL migration and restore passed. Chromium was not rerun for this server fixture. Hosted credential delivery, TLS, and production rotation remain open.

## M6/NFR reservation and venue portability

- Account archives include each owned reservation’s lifecycle dates and exact quote, along with the catalog reference for each linked planner slot. Reservation exports omit owner, replay, and eligibility metadata and remain available after eligibility withdrawal.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified catalogue linkage, a cancelled JPY reservation above JavaScript’s safe integer limit, and second-account isolation. Chromium was not rerun for this export API change.

## M2/NFR itinerary draft portability

- Account archives include retained drafts for owned budgets, their expiry, and validated catalog items with exact amounts. The export excludes approval identifiers and checks ownership of both the draft and budget.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified the draft contents and both accounts' isolation. The first build caught a query result order mismatch, corrected before verification passed. Chromium was not rerun for this API change.

## M3 single-occurrence calendar overrides

- Local calendar previews support moves and cancellations keyed by RECURRENCE-ID, including exceptions listed before their series. A move retains the original occurrence import ID and inherits the series title when omitted. EXDATE takes precedence. Unsupported ranges and duplicate or orphan exceptions are skipped without importing an obsolete series.
- All 74 unit tests, scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified the moved start in the preview. Imports remain create-only. Range overrides and calendar-client interoperability remain open.

## M3 calendar exclusion precedence across clock changes

- An excluded recurrence stays excluded even if a matching override has an invalid replacement time. Other dates in the series still preview.
- All 75 unit tests, scoped lint, and TypeScript passed. The regression test covers a named-zone move across the autumn clock change, stable import identity, and exclusion precedence. Chromium and the database verifier were not rerun for this parser correction.

## M3 file-wide calendar recurrence work limit

- Calendar import now caps recurrence work across the entire file. The limit also counts candidates removed by exclusions, so a small preview cannot conceal excessive expansion. The import error suggests a shorter export range.
- All 76 unit tests, scoped lint, and TypeScript passed. The regression fixture verifies that one fully excluded series fits the limit and eight such series exceed it. Chromium and the database verifier were not rerun for this change.

## M8 persistent forecast temperature preference

- The planner remembers Fahrenheit or Celsius in this browser and defaults to Fahrenheit until changed. The preference stores only the unit. Loading weather after navigation still requires an explicit action.
- Scoped lint and the production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified Celsius after navigation, no automatic forecast load, and one synthetic request after consent.

## M10 same-process database readiness recovery

- The production HTTP fixture starts with an absent, randomly named disposable database and verifies HTTP 503. After creating that database, the same process returns HTTP 200. The fixture stops the process and drops the temporary database before continuing with authenticated checks.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium was not rerun for this server fixture. Hosted and operator incident rehearsals remain open.

## M2 expired itinerary draft retention rehearsal

- The loopback-only cleanup command has an explicit itinerary draft mode. It counts expired drafts by default and removes them with --apply. The existing memory mode keeps its behavior.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. The fixture showed dry-run preservation, deletion of the expired draft, and survival of live drafts for both accounts. Chromium was not rerun for this maintenance change. Scheduled production execution remains open.

## M3/M8 localized forecast dates

- Forecast cards show the actual forecast date and localized rain percentage. The response parser rejects impossible dates, and weather icons expose the condition as an accessible name.
- Scoped lint and the full local verifier passed. Chromium checked the localized date, omission of an impossible date, and the rain icon name. The first run timed out reopening the saved-event dialog after Escape. The fixture now waits for the dialog to unmount before reopening, and the rerun passed.

## M6 reservation history page boundary and expired capacity

- Synthetic HTTP coverage now verifies the 50-record history page boundary, continuation without duplicates, and isolation between owners. Expired holds remain in history and release stock for a new hold. A subsequent hold is refused when the new hold consumes the available capacity.
- The first run used the wrong page size in the fixture. The corrected run passed the production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore. Scoped lint and script syntax checks passed. Chromium was not rerun for this server fixture.

## M3/M8 live calendar preview locale formatting

- An open calendar preview updates its dates and times when browser language preferences change. Gregorian dates and event time zones are preserved. The queued values remain the original instants.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium switched an open preview to German and verified that the selected event still imported with its original duration.

## M7 manual recovery from a transient replay response

- The synced planner tells users that changes remain queued when a temporary server response interrupts replay and points to Retry sync.
- Scoped lint and the full local verifier passed. Chromium injected HTTP 503 during replay, verified that no slot had been committed and that the same operation remained queued, then retried it and verified one saved slot.

## M7 stalled planner replay deadline

- Queued planner requests use a 15-second deadline and still abort when their owning view closes. A stalled request leaves the operation queued and lets the user retry with the same identity.
- All 77 unit tests, scoped lint, and TypeScript passed. The focused test verifies that the request aborts on the deadline and on view cancellation independently. Chromium and the disposable database verifier were not rerun for this change.

## M8 live synced-schedule locale formatting

- Synced activity dates and last-sync times follow changes to browser language preferences. Activity times retain their saved zone and expose their original timestamp through a time element.
- Scoped lint and the full local verifier passed, including production build, two-account HTTP, Chromium, migration replay, schema parity, and restore. Chromium updated an open synced schedule to German and verified that the timestamp and zone were preserved.

## M3 yearly calendar month selection

- Bounded yearly recurrences accept BYMONTH and keep the original day of the month. Repeated months are deduplicated, nonexistent dates are skipped, and months are processed in order. Yearly month checks count toward the existing file-wide work limit.
- All 78 unit tests, scoped lint, and TypeScript passed. Unit coverage verifies count, inclusive end, year interval, duplicate months, missing days, and invalid rules. Chromium and PostgreSQL were not rerun for this parser change.

## M3 yearly calendar day filters

- Bounded yearly rules with selected months now accept month-relative weekday and month-day filters. The parser reuses the monthly date matcher and preserves the file-wide recurrence limit. Year-wide ordinals without selected months remain unsupported.
- All 79 unit tests, scoped lint, and TypeScript passed. Fixtures cover first and last Monday, negative month days, combined filters, and an unsupported year-wide ordinal. Chromium and PostgreSQL were not rerun for this parser change.

## M3 yearly calendar position filters

- Yearly rules with selected months can use BYSETPOS across the year’s matching dates. The parser maintains the file-wide recurrence limit, counting matching dates before position filtering.
- All 80 unit tests, scoped lint, and TypeScript passed. The fixture verifies selecting the last match, selecting first and last together, and rejecting a starting date that does not match. Chromium and PostgreSQL were not rerun for this parser change.

## M3 recurrence positions across clock changes

- The importer removes unresolved local start times before choosing a monthly or yearly recurrence position. A nonexistent clock time no longer consumes a position and suppresses a valid occurrence.
- All 81 unit tests, scoped lint, and TypeScript passed. The regression test checks the second valid Sunday at 02:30 over New York’s spring clock change. Chromium and PostgreSQL were not rerun for this parser correction.

## M10 integrated local verification at 2e08ce5

- Verified application checkpoint 2e08ce5e23ef2be44d0196ec39531f8422732299 on the isolated branch. Repository-wide lint exited zero with 22 warnings and no errors. All 81 unit tests passed.
- The disposable verifier exited zero with Chromium enabled. It covered the production build and its type check, two synthetic authenticated sessions, browser workflows, 39 migrations, schema parity, and backup and restore.
- The original main worktree remained at 42ce172. Hosted CI, deployed identity, production operations, and cohort release are outside this local evidence.

## M1 dashboard nearby discovery location

- Dashboard nearby discovery follows the current profile coordinates. Requests are scoped to the current account, coordinates, and refresh action. Superseded requests are aborted, and the Refresh nearby events control has an accessible name.
- Scoped lint finished with three existing warnings. TypeScript and the full disposable verifier passed, including production build, two-account HTTP, Chromium, migration replay, schema parity, and restore. Chromium verified that the refresh control issues a coordinate-scoped request.

## M1 dashboard discovery failure and retry

- The dashboard distinguishes an unavailable nearby catalog from a successful search with no matches. It offers a retry after a failure and directs empty searches to Discover for broader filters.
- Scoped lint passed with three existing warnings. The local production build, two-account HTTP, Chromium, and disposable PostgreSQL migration, schema parity, and restore passed. Chromium verified a synthetic 503 followed by a successful empty response after retry. The verifier was rerun after the first session became unavailable.

## M1 dashboard saved-event persistence

- The dashboard save control now updates the same account-scoped browser store as Discover and Saved Events. It exposes a named pressed state and waits for the browser store to match the signed-in account.
- Scoped lint passed with two existing warnings. Production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified that saving and removing a synthetic listing both update the rendered control and the persisted account record.

## M1 keyboard navigation to dashboard event details

- Nearby and recommended dashboard events link to their Escapade details. The details page has a named back link. Provider navigation stays on the details page behind its existing URL checks.
- Scoped lint passed with two existing warnings. The production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified that pressing Enter on a nearby event opens its details in the same tab.

## M1/M8 listed catalog currencies

- Dashboard, Discover, Saved Events, and event details use the listed currency for price display. Free listings, unavailable prices, ranges, and upper-bound-only prices have distinct labels. The change affects display and leaves exact ledger and reservation arithmetic untouched.
- All 82 unit tests and TypeScript passed. Scoped lint reported three existing warnings and no errors. The formatter test covers JPY, USD, EUR, free and missing prices, and malformed ranges. Chromium and PostgreSQL were not rerun for this display change.

## M1/M8 explicit USD amount for foreign catalog listings

- Browser-only planner entry no longer copies a non-USD list price into the USD cost field. It identifies the listed currency and requires an explicit USD amount. Synced schedule saves remain available without attaching a budget commitment.
- Scoped lint and the full local verifier passed, including the production build, two-account HTTP, Chromium, migration replay, schema parity, and restore. Chromium verified that the synthetic JPY listing leaves the USD field blank and disables browser-only save until entered. Its offline and online synced saves still produced one slot without a budget link.

## M1/M4 browser-only catalog estimates and spending

- Adding a listing to the browser-only planner stores the entered cost on the activity as an estimate. The dialog directs users to Budget to record a payment separately.
- Scoped lint and the full local verifier passed, including the production build, two-account HTTP, Chromium, migration replay, schema parity, and restore. Chromium created a browser-only activity with a USD 17.25 estimate and verified that the account's expense records did not change. Existing activity and expense records were preserved.

## M1/M4 preserve recorded expenses during browser planner reconciliation

- Opening the dashboard no longer removes expenses whose descriptions start with Mission when their activities are absent. Mission initialization records an estimate on the activity without adding spending. Explicit legacy bookings retain the existing linked-expense behavior.
- All 83 unit tests, scoped lint, and TypeScript passed. The first run exposed a regression in explicit legacy bookings, so that caller contract was restored before the passing run. Chromium and PostgreSQL were not rerun for this browser-store change.

## M1/M4 browser week archive preserves records

- Complete Week archives activities from the displayed browser week only. It keeps other weeks, expense records, and journal entries, and totals only expenses in the archived date range. Insights shows the saved activity details and continues to display earlier summary-only history.
- All 84 unit tests, scoped lint, and TypeScript passed. The store test verifies week boundaries, retained records, and a repeated archive without new activities. Insights had one existing lint warning. Chromium and PostgreSQL were not rerun for this change.

## M1/M4 browser week archive end-to-end verification

- Chromium verified the Complete Week confirmation, movement of the displayed week’s activity into history, retention of the other week’s activity, expense and journal entry, and expansion of the archived activity in Insights.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. The fixture used only synthetic records.

## M1/M4 repeated browser week archive

- Re-archiving the same displayed week adds newly archived activities to its existing history record. The record keeps its identity and original savings goal, and recalculates the week's expense total without counting the week twice. Older records without a week date remain readable.
- All 84 unit tests, scoped lint, and TypeScript passed. The store regression test verifies the stable record, merged activities, and unchanged expenses. Chromium and PostgreSQL were not rerun for this follow-up.

## M1/M4 displayed-week browser budget

- The browser planner subtracts expenses dated within the displayed week. A linked payment from a different week still counts as evidence that an activity was paid, so its estimate does not become outstanding again. The planner uses the same week boundaries for the displayed activities and archive action.
- All 85 unit tests, scoped lint, and TypeScript passed. The new test covers both week boundaries, a linked earlier payment, and an unpaid estimate. Chromium and PostgreSQL were not rerun for this change.

## M1/M4 current-week dashboard and browser budget

- The dashboard budget, dashboard recommendation budget input, and browser Budget overview use the current week under the same browser week-start preference as the Planner. Budget category totals use the same dates. The transactions list retains earlier expenses.
- All 85 unit tests, TypeScript, and the full local verifier passed. Scoped lint reported three existing warnings and no errors. Chromium verified that an earlier expense remains visible in transaction history without contributing to the current-week amount.

## M1/M8 current-week discovery and currency-aware budget filters

- Discover and the AI planner's browser budget use the current week. Discover's USD price limit and dashboard recommendation requests now ask the catalog for free listings or paid USD listings whose upper listed price fits. The optional API parameter retains the existing unscoped price query for older callers.
- Scoped lint passed with one existing warning. The production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. The first fixture also matched a globally visible virtual listing. The corrected test uses a dedicated category and checks a free listing, an out-of-budget USD range, and a JPY listing. Chromium was not rerun.

## M1/M4 savings goal progress uses recorded progress

- Goals displays saved progress values. Browser spending no longer appears as dollars saved or completes a savings goal. Goals at their target appear in the completed list only.
- Scoped lint reported three existing warnings and zero errors. Production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified that a new USD 10 savings goal shows zero progress even when browser expenses exceed that amount.

## M1 goal template prefill and create confirmation

- Quick-start templates preload the editable goal title, timeframe, category, target, unit, and description. The form stays open and reports a failed creation request.
- TypeScript, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium opened the savings template and created its USD 100 goal. Earlier verification caught template typing errors and a separate Insights loading race. Both were corrected before the passing run. Scoped lint reported one existing warning.

## M1 goal deletion confirmation and retry

- Goals keeps the item visible when deletion fails and displays a retryable error. A successful deletion or a server response that the item is already absent removes it from the list.
- The production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium injected HTTP 503, verified that the goal stayed visible, then retried successfully. Scoped lint reported one existing warning.

## M1 goal check-in confirmation and retry

- Goal check-ins display the record returned by the server. A failed check-in preserves the displayed value and reports an error. The page accepts one progress or deletion request at a time, and progress controls have descriptive names.
- TypeScript and the full local verifier passed. Chromium injected HTTP 503 for a check-in, verified that progress stayed at zero, and retried to save progress of one. Scoped lint reported one existing warning.

## M1 stale manual goal progress protection

- The goal page supplies the value it displayed when submitting a manual check-in. The API updates only when that progress and active state still match. A stale request refreshes the page’s goal data and asks the user to review the saved value before retrying.
- All 85 unit tests, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified cross-account denial, invalid comparison input, stale rejection, and an update with the refreshed value. Scoped lint reported one existing warning. Chromium was not rerun for this change.

## M1 browser verification of stale goal progress recovery

- Chromium verified that a stale goal card showing one check-in refreshes to the independently saved value of two after rejection. An explicit retry then saves and displays three.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed.

## Browser portability of archived planner weeks

- Chromium verified the browser download contains archived activity detail, the week date and spending total, the unarchived activity, an earlier expense, and the retained journal entry. The same fixture checks that another account and legacy credentials are excluded.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. The existing exporter already carried these records.

## M1 dashboard browser schedule for the current week

- The dashboard counts upcoming unfinished browser activities in the current planner week and shows the first five in chronological order. The full count and the preview share the same date range and exclude past and invalid activities.
- All 86 unit tests and TypeScript passed. Scoped lint reported two existing warnings. The new schedule test covers order, a completed activity, past and out-of-week times, and an invalid date. Chromium and PostgreSQL were not rerun.

## M0/M1 dashboard account data readiness

- The dashboard waits for the browser store to match the verified session before rendering private summaries, applying onboarding redirects, or fetching with profile coordinates. Catalog saves only appear in that account-ready view.
- TypeScript and the full local verifier passed. Chromium switched between two synthetic users and verified that the first user’s dashboard identity and browser activity were absent for the second user. Scoped lint reported two existing warnings.

## M0/M1 journal account isolation

- The journal waits for the browser store to match the signed-in account before showing entries. Account changes remount the journal editor and clear unsaved form state.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium verified that a synthetic journal entry appears for its owner and is absent under the second account.

## M0/M1 Budget and Insights browser account isolation

- Budget and Insights show browser-held account data only after the store matches the signed-in session. Account switches reset the Budget form.
- Production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium confirmed the second account did not display the first account’s historical expense or archived week. Scoped lint passed with two existing warnings.

## M0/M1 planner and AI planner account isolation

- Planner and AI Planner hold browser state from a different account out of the signed-in view. The Planner remounts its form on account change, and a freshly cleared browser store still allows the privacy confirmation to appear.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified that the second account’s AI Planner showed no browser activities. The first run exposed a hidden confirmation after clearing local data. The corrected run verified that confirmation and account cleanup.

## M0/M2 AI planner browser context session binding

- The AI Planner sends the subject that supplied its browser context. The API rejects a different verified session before using that context. Guest requests identify themselves explicitly, while requests without the header retain the existing API behavior.
- Scoped lint, production build, synthetic two-account HTTP, and disposable PostgreSQL migration and restore passed. HTTP checked signed-in success, signed-out and switched-account rejection, and explicit guest success. The first fixture referenced a header variable before initialization. The corrected run passed. Chromium was not rerun.

## M2 minimize browser context sent for AI planning

- The browser sends occupied intervals without activity titles or prices and no longer fetches or forwards its own event catalog for AI chat. The server retrieves catalog listings for both drafting and general recommendations.
- Scoped lint, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity, and restore passed. Chromium captured a real planning request and checked the signed-in subject, interval fields, and absence of activity details and browser catalog fetches.

## M2 bounded AI planner conversations

- The AI request parser requires a nonempty message, bounds its length and context lists, and accepts only user or assistant history entries. Invalid conversations return HTTP 400 before provider selection. The browser uses the same message limit.
- All 87 unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP checked rejection of a non-user/non-assistant history role and an oversized prompt. Chromium was not rerun.

## M2/M8 AI recommendations respect listed currency and price bounds

- Budget comparisons use the upper listed USD price and retain cents. Other currencies and unknown prices are identified separately in budget responses. Personalized recommendation results use a USD affordability filter before ranking.
- All 87 unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. The synthetic HTTP fixture checks a USD 10.75 listing at the budget boundary, a USD range above it, and a EUR listing. Chromium was not rerun.

## M2 free-event queries filter before ranking

- The free-event starter prompt routes to free-event discovery even when it mentions the weekend. Explicit itinerary requests retain deterministic planning. The server removes paid listings before ranking free-event results.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP verified the real starter phrase returned the synthetic free listing and omitted three paid listings. Chromium was not rerun.

## M2 explicit USD caps in planner requests

- Recognized USD amounts in the prompt can lower an itinerary draft’s available budget. The comparison uses cents, and strict phrases such as under exclude the stated amount. The same cap filters recommendation candidates.
- All 88 unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified a USD 7.24 cap excludes a USD 7.25 event. The first build caught BigInt literal syntax incompatible with the project’s target; the corrected run passed. Chromium was not rerun.

## M2 AI request body size limit

- The AI endpoint reads at most 256 KiB before JSON parsing and returns HTTP 413 when the streamed body exceeds that limit. Malformed JSON or invalid UTF-8 returns HTTP 400.
- All 89 unit tests, scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration and restore passed. The unit fixture checks split UTF-8 and malformed JSON. HTTP verifies an oversized body is rejected even when its message is valid. Chromium was not rerun.

## M2 default-off local conversation model

- Added an operator-gated, per-message opt-in for signed-in AI Planner conversations. The local adapter accepts an HTTP loopback origin only, rejects redirects, times out, validates response text, and falls back to the mock. Deterministic itinerary drafting remains independent.
- All 90 unit tests, scoped lint, TypeScript, production build, two-account HTTP, and disposable PostgreSQL migration and restore passed. Tests verified no request when disabled, rejection of a remote origin, and a mocked loopback success. HTTP verified the default-off route. A live model and the enabled browser journey remain unverified. No provider was activated.

## M2 enabled local conversation HTTP verification

- The production HTTP fixture ran the enabled route against a synthetic loopback model. It received zero requests for missing consent, missing account binding, anonymous use, a mismatched account, and deterministic drafts. The verified opt-in sent the expected user message and returned the model output. A synthetic HTTP 503 triggered the mock fallback.
- Scoped lint, production build with TypeScript, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. A live model and the enabled browser journey remain unverified.

## M2 browser verification of per-message local-model consent

- Chromium verified that the consent control starts unchecked and resets after sending. The browser sent opt-in values of false, true, and false across three requests. The browser fixture used the mock backend, and the enabled HTTP fixture exercised the synthetic loopback model independently.
- Scoped lint and the full local verifier with Chromium passed, including production build, two-account HTTP, and disposable PostgreSQL migration and restore. Live-model quality and deployment remain unverified.

## M2 bounded local-model response body

- The existing streaming JSON limit logic now protects both the planner input and the local model output. The adapter cancels oversized response streams at 128 KiB and falls back to the mock. The 8,000-character model message limit still applies.
- All 90 unit tests, scoped lint, TypeScript, production build, two-account HTTP with the synthetic model, and disposable PostgreSQL migration and restore passed. The regression verifies stream cancellation and fallback. Chromium was not rerun for this server change.

## M10 runtime database outage rehearsal

- The readiness fixture first brought the app up against a missing database and verified recovery after creating it. It then closed existing connections and denied new connections to that same disposable database. Readiness changed from HTTP 200 to 503 and returned to 200 after connections were restored, on the same application process.
- Scoped lint, production build, two-account HTTP, and disposable PostgreSQL migration, replay, schema parity, and restore passed. Chromium and hosted operational rehearsals were not run.

## M3 calendar range overrides

- Local import previews apply iCalendar THISANDFUTURE timing changes and cancellations by original recurrence identity. Explicit single-instance overrides take precedence, exclusions still suppress occurrences, and all-day ranges preserve calendar dates across clock changes. Reimports retain the original per-occurrence operation IDs.
- All 92 unit tests, scoped lint, TypeScript, production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified both shifted times in a file preview. The first run exposed a Saved Events fixture navigation race, corrected before the successful rerun. External calendar-client interoperability remains open.

## M3 private activity venues

- Private custom activities accept an optional coordinate pair. Account-owned coordinates participate in the existing local travel checks for slot creation and edits, catalog saves, and itinerary drafting and approval. Account export includes the saved pair. Migration 40 is additive and leaves prior activities unlocated. An application rollback can leave the added columns intact to preserve venue data.
- All 92 unit tests, scoped lint, production build with TypeScript, two-account HTTP, and disposable PostgreSQL migration replay, schema parity, and restore passed. HTTP covered incomplete coordinate rejection, replay with identical data, changed-coordinate conflict, cross-account denial, and travel conflicts on create, edit, catalog save and itinerary approval. The browser form was not exercised in this run.

## M3 private venue browser verification

- Chromium verified the venue form rejects one coordinate without the other, saves latitude zero with a negative longitude, reloads the exact pair from the owner's activities, and omits the saved activity from the second account's list.
- Scoped lint and the full local verifier passed, including the production build, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore. The API specification now documents the coordinate pair and travel-conflict response.

## M3/M7 manual planner venues and offline replay

- Manual synced slots accept a private coordinate pair, including through the account-bound offline queue. Travel validation covers creation and schedule edits. Coordinates remain fixed through ordinary schedule edits and appear in the owner archive. Migration 41 adds nullable columns with no backfill and can remain in place during an application rollback.
- All 92 unit tests, scoped lint, production build with TypeScript, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP checked invalid and conflicting coordinates, idempotent retries, and insufficient travel gaps. Chromium verified the coordinate pair survives IndexedDB replay and persists on the server. The first browser run exposed a pending archive fixture that could replay before export; the successful rerun explicitly held its sync request.

## M3 local travel mode preferences

- Synced preferences offer general, walking, and cycling straight-line estimates. Drafting, approval, slot creation, and slot edits use the saved mode. Estimates use fixed speeds of 25, 3, and 10 mph respectively and the existing ten-minute buffer for distinct venues. Migration 42 defaults existing preferences to the previous general estimate. Existing slots stay scheduled after a preference change.
- All 92 unit tests, scoped lint, production build with TypeScript, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP verified walking excludes a short transfer accepted by the general estimate, including rechecking an existing draft at approval. Chromium verified cycling persists after navigation. Route-aware travel remains open.

## M8 default-deny adult eligibility

- Private planning groups and reservation holds and confirmations require a server-managed adult verification state alongside existing feature eligibility. Migration 43 defaults every account to unverified without collecting birth dates. Existing owned cancellation, departure, and withdrawal paths stay available. Consumer profile writes cannot set this state and profile reads and archives omit it.
- All 92 unit tests, scoped lint, production build with TypeScript, two-account HTTP, Chromium, and disposable PostgreSQL migration replay, schema parity and restore passed. HTTP verified that a feature flag alone is insufficient, profile changes cannot self-verify, and withdrawal of verification stops confirmation and group access while preserving cancellation and departure. Live age assurance and guardian enrollment remain open. No production eligibility was granted.

## M5 private-group report intake

- Eligible owners and active members can submit a category-only report from the planner. Concurrent repeats keep one record, and account exports include only the reporter's own records. Migration 44 enables row-level security and adds the report table. Deleting the reporting account cascades to its reports, and deleting the group clears the group reference. Application rollback can leave the table intact.
- All 92 unit tests, scoped lint, production build with TypeScript, two-account HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP covered disabled groups, anonymous and mismatched sessions, outsiders and pending invitees, revoked eligibility, input bounds, duplicate requests, and export isolation. Chromium verified the report form confirmation. Operator review, retention policy, and release role checks remain open. Reporting stays disabled by default.

## M5 report table isolation and deletion verification

- The PostgreSQL verifier now checks report row-level security with a restricted role granted direct table privileges. The role cannot read, insert, update, or delete report rows. The fixture also verifies group deletion clears the report's group reference and reporter deletion removes the report.
- The database verifier passed on both the migrated and restored copies. The fixture rolls back its data and role changes after each run. HTTP and Chromium were not rerun for this fixture-only change. Deployed application and operator role permissions remain unverified.

## M5 operator queue and report acknowledgment

- A separately gated operator API lists pending reports without reporter identifiers. Verified allowlisted operators can acknowledge a report, recording the first reviewer and timestamp. Identical retries by that reviewer are safe. Acknowledgment applies no group or account enforcement. Migration 45 leaves existing reports pending.
- All 92 unit tests, scoped lint, production build with TypeScript, synthetic HTTP, and disposable PostgreSQL migration, replay and restore passed. HTTP verified disabled, anonymous, mismatch and non-operator denial, minimized queue output, confirmed concurrent retry, competing reviewer denial, and removal from the pending queue. Chromium was not rerun. Hosted roles, enforcement and escalation procedures, and retention policy remain open.

## M5 reviewed report retention rehearsal

- Added a dry-run-first cleanup for the disposable development database. It applies a strict review-time cutoff and keeps pending and boundary records. It shares argument validation and target checks with availability audit cleanup.
- Scoped lint and the disposable PostgreSQL verifier passed. Synthetic records verified dry run, remote-target and future-cutoff rejection, exact deletion, pending retention, and repeat execution. HTTP and Chromium were not rerun. No production cutoff was chosen or applied.

## M5 private group report review screen

- The private screen shares the API's server-side operator check. It uses the session-bound API to list reports, paginate and acknowledge after confirmation, without requiring consumer onboarding.
- All 92 unit tests, scoped lint, production build with TypeScript, HTTP, Chromium and disposable PostgreSQL migration and restore passed. HTTP verified that a non-operator gets the not-found content without the queue and that the responses are uncached. Chromium exercised opening the queue, canceling acknowledgment, confirming it and seeing the report leave the queue. Early runs uncovered incorrect status and metadata assumptions for Next.js streamed not-found responses. The final test checks rendered denial and absence of the screen.

## M5 group report escalation and resolution

- Operators can move a pending report into an escalation queue and resolve it after follow-up. The report retains both the escalating operator and the resolver. Stale actions cannot bypass the queue state. Unresolved escalations remain outside reviewed-report retention. Existing records retain their state after migration 46.
- Scoped lint, production build with TypeScript, synthetic HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP tested retries, conflicting transitions and different operators. Chromium exercised confirmation and movement through both queues. Unit tests were not rerun for this workflow change. External follow-up and group or account enforcement remain open.

## M5 reversible private-group sharing suspension

- An allowlisted operator can pause sharing through a confirmed action tied to an unresolved escalated report. Resume is a separate confirmed action. Both serialize with group mutations and write an audit record. Migration 47 leaves existing groups active. During a pause, reporting and owned retraction remain available, and the group summary identifies the pause.
- Scoped lint, production build with TypeScript, synthetic HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified blocked sharing, reads, invitations and archive projections, continued reporting and retraction, restored access, and a stale retry that did not reapply the pause. Browser and unit tests were not rerun. The operator screen has no suspension controls yet. Production enforcement criteria and audit retention remain open.

## M5 operator pause and resume controls

- Operators can pause group sharing from an unresolved escalation and resume it from the Paused groups queue even after resolution. Resume requires the suspension timestamp that the operator saw, so a stale confirmation cannot reopen a subsequent pause. An uncertain response can be retried with the same operation ID.
- Scoped lint, production build with TypeScript, HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified an eligible member sees the pause and loses the shared-itinerary control, and an operator can resume after resolving the report. The first run checked the member after the fixture withdrew eligibility. The successful rerun kept eligibility active for the check. Unit tests were not rerun.

## M7 device-bound reflection replay API

- Reflection mutations marked for replay require the matching verified subject, a slot revision, and the previously observed reflection. When device enforcement is enabled, they require a valid enrolled device. The revision and prior reflection checks run with the write. The browser editor still keeps unsaved private text in memory.
- Scoped lint, the production build with TypeScript, synthetic HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified missing and revoked device denial, missing prior state, stale slot revision, and a successful replay and retry with an enrolled device. Chromium and unit tests were not rerun.

## M7 in-memory offline reflection save

- An already-open reflection editor can queue a save offline and submit it after reconnection. Private text stays in the editor's memory and can be removed from the pending save before reconnection. Replay sends the observed slot revision and prior reflection. A failed save leaves the draft available in the open editor.
- Scoped lint, production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified that a queued draft stays out of IndexedDB and saves automatically on reconnect. Unit tests were not rerun. Fresh offline navigation still uses the public fallback.

## M7 offline reflection conflict recovery

- Chromium verified cancellation leaves the draft editable, and a reflection saved by another session before replay stays intact. The open editor displays the conflict and retains the local draft in memory without adding the text to IndexedDB.
- Scoped lint and the full local verifier passed, including production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration and restore. This checkpoint changed fixtures and documentation only.

## M0.02 installed dependency and offline install audit

- On Windows with Node 22.12.0 and npm 11.12.0, all 505 installed entries checked against the lockfile matched their pinned versions. The remaining 69 entries were optional and absent. Every one of the 574 package entries records an integrity digest and a source at the public npm registry. These checks compare metadata and do not compute installed artifact hashes.
- npm ls --all --offline --json exited 0 and reported five optional WebAssembly-related packages as extraneous in its resolved tree. All five are present in the lockfile at the installed paths and versions. The current worktree's dependencies and manifests were left intact.
- A clean npm ci attempt in a temporary directory with networking, lifecycle scripts, and auditing disabled failed with ENOTCACHED for zustand 5.0.10. A fresh installation and a current advisory scan remain unverified. No packages were downloaded.

## M6 paused inventory and outstanding holds

- Unconfirmed, unexpired holds display a paused status when inventory is inactive. Replay and confirmation report the pause without changing the quote or expiry. Owners can still release a paused hold. If inventory reopens before expiry, confirmation uses the original quote.
- All 92 unit tests, scoped lint, production build, synthetic HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified unchanged ownership and quote through a pause, blocked new holds and confirmation, and successful confirmation after reopening. The paused status was not exercised in Chromium. Merchant onboarding and live inventory remain open.

## M6 paused inventory browser verification

- Chromium verified the paused hold preserves its visible quote, offers release without confirmation, and restores confirmation after reactivation. A second held reservation was released while paused.
- Scoped lint and the full local verifier passed, including the production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration and restore. This checkpoint changed only fixtures and documentation.

## M6 audited internal inventory operations

- A separately gated operator API reads inventory by ID and can pause or resume it after explicit confirmation. It serializes with hold and confirmation operations using the inventory row lock. Stale revisions fail and exact retries preserve later state. Migration 48 adds an inventory revision and a row-level-security-protected audit table without changing the active state of existing inventory.
- Scoped lint, production build with TypeScript, synthetic HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified the separate operator scope, concurrent retries, stale revisions, audit identity, and consumer hold behavior through the pause and resume. Chromium and unit tests were not rerun. Operator UI, hosted role permissions, and merchant onboarding remain open.

## M6 private inventory operator screen

- The inventory screen looks up a record by code and requires confirmation before pausing or reopening. It uses the same server-only allowlist as the inventory API and keeps the original operation ID when a response is uncertain.
- Scoped lint, production build, HTTP, Chromium, and disposable PostgreSQL migration and restore passed. The browser exercised lookup, cancellation, pause and reopening through the operator screen and then checked consumer hold behavior. HTTP verified a group review operator without inventory permission receives an uncached denial. Unit tests were not rerun.

## M6 inactive internal inventory creation

- Authorized inventory operators can create an inactive record with capacity and an exact per-place quote. Creation is idempotent per operator and records the verified operator in the database. Activation remains a separate confirmed action. Migration 49 adds a nullable creator field for existing records.
- Scoped lint, production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP checked unauthorized creation, rejection of active creation and overflow, exact JPY pricing, replay, changed-input conflict, and denial of holds against new inactive inventory. Chromium created an inactive USD inventory record from the form. Unit tests were not rerun. Merchant identity, payment, and live inventory remain open.

## M6 merchant application intake and review API

- A verified account can submit one private business-name application and read the decision. A separately authorized reviewer can approve or decline a pending application from another account. Approval records a decision without granting inventory or payment permissions. Migration 50 adds the protected application table and deletion follows account ownership.
- Scoped lint, production build, synthetic HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified concurrent submission convergence, changed-input conflicts, subject isolation, self-review denial, decision replay, and owner-only archive data. A duplicate fixture identifier was corrected before the passing lint and HTTP runs. Chromium and unit tests were not rerun. Applicant and operator screens, merchant identity proof, organization ownership, and activation remain open.

## M6 merchant application and review screens

- The gated applicant screen submits and reads the caller's application. An authorized reviewer can page through pending applications and confirm an approval or decline from a separate private screen. Both use session-bound APIs. The reviewer cannot see their own application in the queue.
- Scoped lint, production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium exercised applicant submission, reviewer cancellation and confirmed decline, and applicant status after reload. Unit tests were not rerun. Merchant identity verification and live activation remain open.

## M6 private merchant listing drafts

- Approved applicants can create and list private listing drafts. Confirmed withdrawal erases the draft text and keeps a replay marker so a delayed retry cannot restore it. Account export includes only the caller's current drafts. Migration 51 adds a protected table and account deletion cascades through the application. Drafts stay outside discovery and inventory.
- Scoped lint, production build with TypeScript, synthetic HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified pending applicant denial, idempotent create and withdrawal, cross-account isolation, archive ownership, and erased content. Chromium and unit tests were not rerun. The draft editor, listing publication, and live activation remain open.

## M6 private merchant listing draft screen

- The approved merchant application screen can create, list and withdraw drafts when the draft feature is enabled. The create form retains its operation ID after an uncertain response. Withdrawal requires confirmation.
- Scoped lint and the full local verifier passed, including production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration and restore. Chromium verified a declined applicant has no draft controls and an approved applicant can create and withdraw a draft, with withdrawal preserved after navigation. Unit tests were not rerun. Editing existing drafts, publication, and live activation remain open.

## M6 revision-checked merchant listing draft editing

- Approved applicants can edit a private draft. The server checks ownership and revision, rejects stale edits, and recognizes exact retries of the latest edit. Original creation retries return the current draft without restoring old content. Migration 52 initializes existing drafts at revision zero. Withdrawal erases the text and edit metadata.
- All 92 unit tests, scoped lint, production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration, schema parity and restore passed. HTTP covered cross-account denial, stale revisions, replay, and rejection after withdrawal. Chromium edited a saved draft before exercising withdrawal. Listing publication, merchant identity verification, and live activation remain open.

## M6 private listing review submission

- Approved applicants can confirm submission of a specific draft revision. Replays are idempotent for that revision. An edit clears the submission, and withdrawal erases it. Migration 53 enforces the revision and withdrawal rules in PostgreSQL. Drafts remain private pending a reviewer workflow.
- Scoped lint, production build, synthetic HTTP, Chromium, and disposable PostgreSQL migration, schema parity and restore passed. HTTP covered cross-account denial, required confirmation, replay, stale revisions and clearing on edit and withdrawal. Chromium covered cancellation and confirmation. Unit tests were not rerun. The internal reviewer queue and decision workflow are the next local slice.

## M6 private listing review API

- Allowlisted merchant reviewers can list pending submissions from other applicants and confirm approval or decline for a specific submitted revision. Decisions are replay-safe for the same reviewer and revision. Owners can see their decision and date. Migration 54 ties decision metadata to an active submission, and editing or withdrawing clears it.
- Scoped lint, production build, authenticated HTTP, and disposable PostgreSQL migration, schema parity and restore passed. HTTP covered reviewer authorization, explicit confirmation, replay, conflicting decisions, stale revisions, withdrawal and owner-visible status. Chromium and unit tests were not rerun. The reviewer screen, listing publication and live activation remain open.

## M6 private listing reviewer screen

- The merchant operations area links to a gated queue for submitted listings. Reviewers can confirm approval or decline for the displayed revision. The queue refreshes after decisions and stale responses. Merchants see the recorded status in their private draft list.
- All 92 unit tests, scoped lint, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium verified that the reviewer can cancel a pending confirmation, then approve the submission, and that the merchant sees the decision after navigation. Listing publication, verified merchant identity and live activation remain open.

## M6 controlled merchant listing publication API

- Owners can publish or unpublish an approved revision with confirmation and a publication version. Editing or withdrawing removes it from the cohort. Migration 55 enforces approval for published records. The default-off listing API returns only the title, description and ID to authenticated members of the configured reader cohort.
- Scoped lint, production build, authenticated HTTP, and disposable PostgreSQL migration, schema parity and restore passed. HTTP covered cohort denial, ownership, approval and confirmation, publish replay, unpublish, stale replay denial, and removal on edit. Chromium and unit tests were not rerun. Merchant controls, the cohort catalog screen, and live release remain open.

## M6 merchant publication and cohort catalog screens

- Merchants can confirm publication or removal of an approved listing. Eligible readers can browse the paginated cohort catalog. The server-rendered catalog and API share the same authorization and listing fields.
- Scoped lint, type check, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed after correcting catalog cursor typing. Chromium verified cancellation, publication, visibility to an eligible reader, and removal after unpublishing. Unit tests were not rerun. Merchant identity verification, referrals, live inventory, and payments remain open.

## M6 reviewed merchant referral links

- An optional HTTPS website link is reviewed with the listing revision. The catalog exposes it only when the listing is published and its exact origin is still allowlisted. Links omit the referrer. Escapade neither contacts the destination on the server nor tracks clicks. Migration 56 preserves existing drafts with no link and withdrawal erases the URL.
- Scoped lint, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP rejected unapproved schemes, lookalike domains, credentials, unexpected ports, query parameters and fragments. Chromium verified the destination and noreferrer without navigating externally. Unit tests were not rerun. Live merchant identity, organization ownership, inventory and payments remain open.

## M8 locale-aware catalog display

- Discovery cards, saved listings and event details use browser locale and time zone for event dates. Listed prices use browser formatting and retain the source currency code. Event details use a consistent server fallback until browser preferences are available.
- Scoped lint completed with three existing warnings, standalone type check passed, and the production build, authenticated HTTP, Chromium, and disposable database migration and restore passed after correcting source encoding. Chromium verified German event dates and JPY formatting in saved listings and event details. Unit tests were not rerun.

## M10 merchant catalog incident rehearsal

- The synthetic HTTP verifier restarted the same candidate with the catalog disabled, with referrals disabled, and with its original configuration against one disposable database. It verified shutdown on the API and uncached page, owner access to the preserved draft, selective removal of referral links, and recovery of the original listing and link.
- Scoped lint, production build, authenticated HTTP and disposable PostgreSQL migration and restore passed after correcting the raw response assertion. Chromium and unit tests were not rerun. The release runbook documents the operator steps. Hosted incident rehearsal and release approvals remain open.

## M7 competing offline slot updates

- The browser checks for an existing edit, cancellation or completion and enqueues a new update in the same IndexedDB transaction for that account and slot. The planner hides competing actions while the update is pending. Existing conflicted entries remain reviewable.
- Scoped lint, production build, authenticated HTTP, Chromium and disposable PostgreSQL migration and restore passed. Chromium checked the pending cancellation controls and stale replay recovery. A JSX error was fixed and a later reservation fixture timeout did not recur on the full rerun. Simultaneous tab submission and unit tests were not run.

## M7 two-tab verification of queued slot updates

- Chromium opened the same activity in two tabs sharing one account and browser profile. One tab staged an edit while the other queued a cancellation. The stale editor then tried to submit and displayed the pending-update message. IndexedDB contained only the cancellation for the activity. The existing stale-replay checks continued through recovery.
- Scoped lint, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. This checkpoint changed the fixture and documentation. Simultaneous writes and unit tests were not rerun.

## M9 availability grant revocation retries

- Owners can retry revocation after an uncertain response. Concurrent and repeated revocations return success while preserving the original timestamp and access history. Other accounts still receive 404. Grant consent bodies are limited to 4 KiB.
- Scoped lint, production build, authenticated HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified competing owner revocations, timestamp stability, cross-account denial after revocation, retained history, refusal of consumer access after revocation, and HTTP 413 for oversized consent. Chromium and unit tests were not rerun.

## M9 browser recovery after an uncertain revocation

- Availability sharing now tells the owner how to retry when it cannot confirm revocation. Chromium discarded the first successful response, verified the database had recorded revocation, then retried from the still-open confirmation. The second response preserved the first timestamp and the 26 retained access records.
- All 92 unit tests, scoped lint, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed.

## M5/M10 group report reviewer access removal

- The HTTP fixture removed one reviewer's subject from the runtime allowlist and restarted the same application build against the same disposable database. The removed reviewer's existing session lost read, write, and page access to group report review. The second reviewer still saw the pending report. The removed reviewer's separately assigned inventory permission continued to work. Restoring the allowlist restored queue access.
- Scoped lint, production build, authenticated HTTP, and disposable PostgreSQL migration and restore passed. This checkpoint changed tests and documentation. Chromium and unit tests were not rerun. Hosted permission verification and operator ownership remain open.

## M0/M10 integrated local verification at fd8f89e

- Verified candidate fd8f89e411c3e2eda741fa2707b000a69c363ddf on Windows with Node 22.12.0 and npm 11.12.0. Repository-wide npm run lint exited zero with 15 warnings and no errors. npm run type-check exited zero, and all 92 unit tests passed.
- The full local verifier exited zero. It built the production app, ran the authenticated HTTP and Chromium workflows together, and verified all 56 migrations, schema parity, and disposable backup and restore. The run included the merchant catalog shutdown rehearsal, group reviewer removal, two-tab planner contention, and availability revocation retry.
- This checkpoint records local evidence. Hosted CI, deployed identity and roles, external service verification, and release authorization remain open.

## M0 repository lint cleanup

- Removed unused imports, catch bindings and one obsolete ESLint directive. Repository lint passed with zero errors and five warnings, down from fifteen. The remaining warnings concern the landing-page image element, the unused BudgetTracker compact prop, and unused parameters in feature-tier stubs.
- Standalone type checking and all 92 unit tests passed. Production build, HTTP, Chromium and database checks were not rerun for this cleanup.

## M3 daily calendar recurrence weekday filters

- The local calendar importer accepts unnumbered BYDAY filters on daily rules. It applies the interval first, then counts matching occurrences while preserving local start times and existing exclusion and override rules.
- All 93 unit tests, scoped lint, type check, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Tests covered count, interval, inclusive cutoff, exclusions, daylight-saving changes, and invalid filters. Chromium previewed a weekday-filtered series with a range override. External calendar-client interoperability remains open.

## M3 calendar recurrence month filters

- The local calendar importer accepts BYMONTH on daily, weekly, and monthly rules. Matching months filter the original interval sequence and count only admitted occurrences. Yearly month selection keeps its existing behavior.
- All 94 unit tests, scoped lint, and type checking passed. Focused tests covered cross-year weekly intervals, daily weekday intersections, monthly last-day selection, inclusive cutoffs, and invalid fields. The production build, HTTP, Chromium, and database verifier were not rerun for these parser cases.

## M3 weekly calendar recurrence positions

- The local calendar importer accepts BYSETPOS on weekly rules. Positions select matching dates within the week defined by WKST and honor weekday and month filters. Missing or ambiguous local start times are skipped before selection.
- All 95 unit tests, scoped lint, and standalone type checking passed. Focused tests covered alternate week starts, fortnightly intervals, month edges, inclusive cutoffs, and a daylight-saving gap. Production build, HTTP, Chromium and database verification were not rerun for this parser slice.

## M3 browser verification of month and weekly position filters

- Chromium uploaded a calendar file with a January-only weekly rule selecting the last matching weekday. The preview showed the two expected Friday occurrences across a year boundary, both unchecked. Existing selected-event import and queue checks continued through replay.
- Scoped lint, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. This checkpoint changed only the browser fixture and documentation. Unit tests were not rerun. External calendar-client interoperability remains open.

## M4 expense history category filters

- The synced budget screen can show one exact category, uncategorized expenses, or all entries. Pagination remains scoped to the selected budget and category, and the filter stays selected when the ledger refreshes.
- All 95 unit tests, scoped lint, production build, authenticated HTTP, and disposable PostgreSQL migration and restore passed. HTTP verified filtered pagination, literal matching, uncategorized entries, and cross-account denial. Chromium verified applying and clearing the filter on the earlier query build. The final adjustment to match the ledger's case-sensitive labels was verified with HTTP.

## M4 spending category drill-down

- Spending by category links to the matching entries in the selected budget. Uncategorized totals link to uncategorized entries. Switching the filter loads a fresh history page, while clearing it restores all entries.
- Scoped lint, type checking, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed on the final category query. Chromium verified the Transport drill-down, empty results for a missing category, and recovery to all expenses. Unit tests were not rerun for this UI change.

## M4 recovery after a stale filtered expense cursor

- Expense history offers a reload when its pagination cursor no longer belongs to the selected category. Reloading starts from page one and preserves the filter.
- All 95 unit tests, scoped lint, type checking, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP recategorized the cursor expense and confirmed the old cursor was rejected. Chromium simulated that response and verified the reload recovered the same category.

## M3 sparse recurrence cutoff

- Calendar import stops scanning recurrence periods once their earliest possible local start falls beyond UNTIL. A short sparse series no longer spends its expansion budget scanning later months, and a local date on the day after the UTC cutoff can still match the inclusive cutoff instant.
- All 96 unit tests, scoped lint, and type checking passed. Regression coverage includes a file with 30 sparse monthly series and a UTC cutoff that falls on the preceding local calendar day in the UTC representation. Production build, HTTP, Chromium, and database checks were not rerun for this parser fix.

## M3 repeat dates with explicit durations

- Timed calendar repeat dates can specify an explicit end or a duration. A period on an existing recurrence replaces its end while preserving its import identity. Duplicate periods with different ends are rejected, and exclusions still take precedence.
- All 97 unit tests, scoped lint, and type checking passed. Focused tests covered explicit ends, duplicate and invalid periods, exclusion, and a duration crossing a daylight-saving change. Production build, HTTP, Chromium, and database verification were not rerun for this parser change.

## M3 browser verification of repeat-date durations

- Chromium previewed a timed repeat with a 25-minute, 15-second duration, selected only that occurrence, and saved its exact start and end to the synced planner. Importing the same occurrence again returned the existing slot. The overlap recovery fixture still passed.
- Scoped lint, production build, authenticated HTTP, Chromium and disposable PostgreSQL migration and restore passed. This checkpoint changed the browser fixture and documentation. Unit tests were not rerun. External calendar-client interoperability remains open.

## M3 busy-only calendar export

- The synced planner can download a calendar of merged busy intervals clipped to the selected week. The file says Busy for each interval and omits titles, reflections and slot identifiers. The calendar endpoint keeps the existing owner scope and private cache policy.
- All 98 unit tests, scoped lint, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Unit tests verified clipping and merging. HTTP verified private response headers and account isolation. Chromium downloaded the busy calendar and verified activity details were absent. External calendar-client interoperability remains open.

## M1 dashboard synced activities for the current week

- The dashboard shows up to five remaining synced activities for the account and configured week. It uses the existing authenticated planner endpoint and offers retry when the schedule cannot be loaded. The browser activity empty state now identifies its source.
- Type checking, scoped lint with one existing image warning, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. After removing a leftover offline network block from the fixture, Chromium verified that an owned synced activity appears on the dashboard and is absent for the second account. Unit tests were not rerun.

## M1 dashboard active synced budgets

- The dashboard shows up to five active synced budgets and their exact remaining balances in the recorded currencies. The account-bound API orders active periods by end date and uses the same ledger calculation as the budget detail page.
- Type checking, scoped lint with one existing image warning, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP verified owner binding, exclusion of past and future budgets, and exact parity with the ledger summary. Chromium verified the owner's JPY balance and the second account's isolated USD balance. Unit tests were not rerun.

## M1 dashboard synced goal progress

- The dashboard shows the three most recently created synced goals using the same derived completion progress as Goals. The dashboard view is account-bound and limits the response to display fields.
- Type checking, scoped lint with one existing image warning, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. HTTP verified the minimized response and account binding. Chromium showed the owner's completed goal and the second account's empty state. Unit tests were not rerun.

## M5 private planning-group messaging

- Added opt-in plain-text messages for eligible adult private groups. Owners and editors can send, and viewers can read. Server checks bind requests to the authenticated subject and active group membership. Sending is replay-safe. Author withdrawal, departure, and revocation erase the message body and retain the replay marker.
- Group suspension blocks reads and sends while preserving author withdrawal. Account archives contain only the account holder’s unwithdrawn authored messages. The planner controls are gated separately at build time.
- All 98 unit tests, scoped lint, the production build, and authenticated HTTP assertions passed. The server checks covered viewer restrictions, replay, pause, withdrawal, departure, and author-scoped export. The Chromium fixture reached the owner send and viewer read assertions, then stopped on a malformed browser expression. The expression was corrected and the full verification is being rerun.
- The corrected Chromium run passed. An owner sent and withdrew a message, and the invited viewer could read it with neither a composer nor a withdrawal action. The same run passed the production build, authenticated HTTP suite, and disposable PostgreSQL migration, replay, parity, and restore checks. Hosted moderation and public community features remain open.

## M5/M10 database isolation for private messages

- The disposable database verifier now checks message privacy on the migrated database and again after restore. A restricted role with table grants could neither read, insert, update, nor delete private messages. Author deletion removed only that author’s messages, and group deletion removed the remaining messages.
- Disposable PostgreSQL verification passed, including the direct policy assertions, migration replay, schema parity, and synthetic restore. Hosted database roles remain unverified.

## M8 locale-aware shared planner timestamps

- Shared itinerary timestamps, private group message dates, and reservation expiry times respond to browser language changes. Shared activities keep their recorded IANA time zone and expose machine-readable timestamps.
- Scoped lint, type checking, production build, authenticated HTTP, Chromium, and disposable PostgreSQL migration and restore passed. Chromium switched to German while each view was open and checked the displayed timestamp against the same underlying instant. Unit tests were not rerun for this presentation change.

## M4 exact entry for the browser budget

- The browser budget accepts USD amounts only when they can round-trip to the same cents in existing browser storage. Expense amounts must be positive and the budget may be zero. Sub-cent, exponent, negative and unrepresentable amounts produce a field error. Historical browser records keep their existing rounding behavior.
- All 99 unit tests, scoped lint, production build, authenticated HTTP, Chromium and disposable PostgreSQL verification passed. Chromium rejected an exponent budget and a sub-cent expense without changing storage, then saved exact amounts and verified the budget after navigation.

## M0/M1 session-bound planner settings

- Planner availability and preferences bind each read or update to the verified session and the expected account. Both endpoints send private no-store responses and reject oversized bodies. Planner forms and dashboard recommendations send the signed-in subject.
- Scoped lint passed with the existing dashboard image warning. Type checking, production build, authenticated HTTP, Chromium, and disposable PostgreSQL verification passed. HTTP rejected missing or stale account headers and oversized updates and verified that owner settings were unchanged. Unit tests were not rerun for this transport change.
