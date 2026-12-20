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
