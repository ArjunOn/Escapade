# Approved ADR register v1.0

Architecture direction approved; exact versions and physical schema remain conditional on audit.

- ADR-001: Modular monolith
- ADR-002: Incremental evolution of existing app
- ADR-003: Progressive workspace architecture
- ADR-004: TypeScript primary
- ADR-005: PostgreSQL primary
- ADR-006: Prisma with reviewed SQL
- ADR-007: Supabase Auth
- ADR-008: Central policy engine
- ADR-009: Versioned REST API
- ADR-010: Exact monetary values
- ADR-011: Timezone-aware ranges and availability
- ADR-012: Provider-independent AI orchestration
- ADR-013: Explicit agent permissions and approvals
- ADR-014: Hard constraints then personalized ranking
- ADR-015: Local storage and versioned synchronization
- ADR-016: PostgreSQL jobs and transactional outbox
- ADR-017: Replaceable provider adapters
- ADR-018: Shared contracts and domain logic across clients
- ADR-019: Progressive shared-platform extraction for PS AIA
- ADR-020: AI-assisted vertical slices
- ADR-021: Automated tests and independent verification
- ADR-022: Feature flags and controlled activation
- ADR-023: Local-first development and progressive funding
- ADR-024: Purpose-specific permissions and retention
- ADR-025: Selective open-source components

New or materially changed decisions require a written rationale, alternatives, risks, evidence and product owner approval. Do not silently supersede an ADR.


## ADR-026: The planner acts first on reversible requests (2026-12-20)

- Decision: when someone asks the AI planner to change something, such as "set my budget to 400", it makes the change at once and replies with the result and an Undo button. This replaces asking for confirmation first.
- Rationale: the product owner asked for it on 2026-12-20. A confirmation step made simple requests feel broken.
- Scope: budget, adding and removing spending, adding to My Week, creating a goal, adding a journal entry, changing name or city, theme and opening pages. Each one except the journal entry can be undone from the reply. Deleting an account, signing out, sharing and payments are not available to the planner.
- Alternatives: confirming every action (the previous rule), or a model that chooses its own tools. A model is not connected yet; commands are read by fixed rules in `src/lib/planner-commands.ts`.
- Risks: a misread request changes the wrong thing. The reply always says what changed, and Undo restores it.
- Evidence: `tests/planner-commands.test.mjs` and the planner part of `tests/offline-browser.integration.mjs`.

## ADR-027: Onboarding answers are kept with the sign-in account

- Decision: name, vibes, interests, spending style, city with coordinates, and the weekly budget are saved in the person's own Supabase Auth user metadata (`escapade`), and loaded at sign-in.
- Rationale: they lived only in the browser, so every new browser or cleared one asked for onboarding again.
- Scope: preferences only. The metadata is editable by its owner, so `readSavedProfile` checks every field and no server code may use it for permissions. Application identity stays in `User.authUserId`.
- Alternatives: columns on `User`, which need a production schema change; move there if the server ever needs these answers.
- Risks: a browser that already has answers keeps its own, so edits made on two devices do not merge. Spending, My Week and the journal still live only in the browser.
- Evidence: `tests/saved-profile.test.mjs` and the sign-in sequences in `tests/offline-browser.integration.mjs`.

## ADR-028: Food and places come live from Google and are not stored (2026-12-30)

- Decision: signed-in people can look up restaurants and other places through Google's Places API (New), on Discover, on event pages and in the AI planner. Results go straight to the browser; the server keeps none of them.
- Rationale: the product owner asked for live Google Maps data. Google's terms forbid scraping its pages and forbid storing names, addresses, ratings or reviews, so an import like the event catalog is not allowed.
- Cost boundary: each search is one Text Search Enterprise + Atmosphere request, free for 1,000 a month and $40 per 1,000 after that. The server stops at 30 searches a day for everyone together, counted in the existing `PsAiaConsumerQuota` table by Pacific day, so no migration was needed. A daily quota in Google Cloud is the second stop.
- Scope: places only. Google has no events API or feed; it builds its event listings from ticket sites and from `Event` markup on venue pages. Escapade reads Ticketmaster and venue feeds itself.
- Display rules: results carry the "Google Maps" credit, any other named source, and links to Google's terms and privacy policy. They may not be shown on another company's map, and must not be saved to My Week automatically.
- Alternatives: Gemini with Google Maps or Search grounding (needs billing on current models, and returns text that may not be indexed or reused), Google result scrapers (against Google's terms), OpenStreetMap (free, but no ratings, prices or reliable hours).
- Risks: 30 searches a day is shared, so one person can use them up. Google's terms also bar using Places in "a listings or directory service"; the owner should confirm Escapade's use before charging money or launching widely.
- Evidence: `tests/google-places.test.mjs`, `tests/planner-commands.test.mjs`, and the places checks in the database, HTTP and browser integration tests.
