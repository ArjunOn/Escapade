# 02 — Architecture

## System overview

```
Browser (Next.js Client)
  │
  ├── AuthContext (Supabase JS SDK)
  ├── Zustand store (client state, persisted to localStorage)
  │
  ├── Next.js App Router (React Server + Client Components)
  │     ├── Server-side: Layout, metadata, SSR pages
  │     └── Client-side: All interactive pages and components
  │
  └── API Route Handlers (Next.js /api/*)
        ├── /api/events     → Prisma → Supabase Postgres
        ├── /api/ai/plan-weekend → deterministic planner + mock response
        └── /api/goals      → Prisma → Supabase Postgres

Optional integration targets:
  ├── Supabase             → hosted Auth + Postgres (not verified here)
  ├── Eventbrite/Ticketmaster → operator-gated catalog ingestion
  ├── Open-Meteo           → direct client forecast request, build-flag off by default
  ├── Geocoding            → not configured; typed city is not geocoded
  └── Vercel               → possible hosting target, not an active deployment
```

The diagram distinguishes implementation targets from active services. No provider ingestion or hosted database is assumed. The current cost and availability terms for external services have not been verified, so do not enable them under the zero-additional-budget constraint without an approved cost check. Cloud AI providers are disabled in this build. Conversation replies use the local mock unless an operator enables the optional loopback-only Ollama path and the signed-in user opts in for that message. Itinerary feasibility and approval remain deterministic.

---

## Tech stack decisions

### Next.js (App Router)
Used for file-system routing, React Server Components, streaming, and the shared app shell. The checked-in package manifest and lockfile are the source of the installed framework version; a hosting target is not evidence of an active deployment.

### Supabase
Supabase Auth and PostgreSQL are supported integration targets. Local verification uses synthetic sessions through a loopback Auth fixture and a disposable PostgreSQL cluster. Hosted identity, hosted database configuration, current provider pricing, and release roles are not established by local tests. Do not assume an external free tier or activate a hosted service without the required release and spending gates.

### Prisma ORM
Type-safe query builder on top of the Supabase Postgres connection. Schema lives in `prisma/schema.prisma`. Migrations run via `npx prisma migrate dev`. Prisma client is exported as `db` from `src/lib/db.ts`.

### Zustand (persisted)
The browser store keeps a subject-keyed account cache and local UI state. Some offline planner and settings edits use explicit versioned account-scoped queues; server-synced records go through owner-authorized API routes. Browser storage is not an authorization boundary, and its contents never authorize a protected server operation by themselves.

### Tailwind CSS (v4)
CSS variables defined in `globals.css` are the source of truth. Tailwind is used for layout and spacing; semantic classes (`.card`, `.btn-primary`, `.nav-item`) are defined in globals.css for reusability.

---

## Authentication flow

```
1. User enters email + password on /signup
2. authService.signUp() calls supabase.auth.signUp()
3a. Email confirmation OFF:
    - Supabase returns { user, session }
    - AuthContext sets user state
    - RouteGuard allows navigation to /onboarding
3b. Email confirmation ON:
    - Supabase returns { user, session: null }
    - authService detects hasSession: false
    - Signup page shows "Check your inbox" screen
4. Sign-in follows same pattern via supabase.auth.signInWithPassword()
5. onAuthStateChange fires on every auth event
    - AuthContext subscribes and updates React state
    - SIGNED_UP with null session is explicitly skipped (prevents clearStore())
6. RouteGuard (wraps all pages) enforces:
    - Unauthenticated → public landing, authentication, callback, and read-only catalog discovery routes; other routes redirect to /login
    - Authenticated + onboarding incomplete → /onboarding
    - All other routes: render normally
```

**Key files:**
- `src/lib/auth-service.ts` — all Supabase auth calls, custom error types
- `src/contexts/AuthContext.tsx` — React context wrapping auth state
- `src/components/layout/RouteGuard.tsx` — route protection
- `src/components/layout/ShellWrapper.tsx` — conditionally renders Navbar

---

## Data flow for events

```
Guest opens /discover or a signed-in user opens discovery/dashboard
  │
  ├── Fetch from /api/events (GET)
  │     └── bounded Prisma query to active ExternalEvent catalog records
  │
  └── Refresh reloads the stored catalog; it does not contact an event provider
```

Guest discovery starts in a fixed curated region, can be pointed at another city through `/api/locations`, and exposes no saved-event, planner, profile-location, or budget data. Event ingestion is a separate operator-gated path; provider credentials, consent, privacy, freshness, and cost boundaries must be reviewed before provider activation. The local catalog and loopback fixtures do not imply live listings.

---

## AI Planner flow

```
User types a message in /ai
  │
  └── POST /api/ai/plan-weekend
        ├── Validate the session-bound request and bounded conversation
        ├── Build itinerary candidates and enforce feasibility deterministically
        ├── Use the local mock for conversation by default
        └── Optionally use loopback Ollama after operator and per-message opt-in
```

Cloud provider adapters are disabled. The model does not approve or execute itinerary changes; the separate owner-bound draft approval endpoint rechecks catalog, availability, budget, and schedule constraints before writing.

---

## State management

```
Zustand store (src/store/index.ts):
  accounts          UserData keyed by verified Supabase Auth subject
  legacyAccounts    archived email-keyed data, unavailable to regular signed-in UI
  currentSubject    active Auth subject (not persisted as the selected session)
  userProfile       { name, location, lat, lng, preferences, vibes, budgetTier,
                      weeklySavingsGoal, onboardingCompleted }
  expenses          Expense[]   — weekly spending log
  activities        Activity[]  — planner items
  savedEventIds     string[]    — bookmarked event IDs
  availabilityWindows Window[] — free time slots for AI planning
```

On login: `setAuthUser(subject, email)` selects or creates data under the verified Auth subject; an email match does not claim legacy records. On logout, active session state is cleared. Profile, goals, budget, and planner server records are separately scoped to the verified application owner.

---

## Database schema (key models)

`prisma/schema.prisma` is the schema source of truth. It includes the existing `User` model with a nullable unique `authUserId` mapping, `ExternalEvent` catalog entries, and owner-linked domain models such as `Goal`, `BudgetPeriod`, and `PlannerSlot`. The history in `prisma/migrations/` is authoritative; the old email-owned `Event` and `Goal` example schema is not used.

---

## Deployment

- **Hosting:** Vercel was a proposed target; active project configuration and deployment behavior are unverified here.
- **Environment:** Hosted Supabase Auth, database roles, pricing, and production configuration are unverified.
- **Build command:** `npm run build` (Next.js)
- **CI:** A manually triggered, read-only verification workflow exists; hosted execution and fresh hosted dependency installation remain unverified.
- **Release:** Use `docs/RELEASE_READINESS.md`; local development does not authorize a production target, merge, or deployment.

---

## Key architectural decisions and tradeoffs

| Decision | Tradeoff |
|----------|----------|
| Subject-keyed browser cache and versioned offline queues | Local continuity with explicit account scoping; the server remains the authorization boundary |
| Stored catalog with separately gated ingestion | Guests can browse stored public records; choosing a city imports it at most once a day, within a listing cap |
| Local disposable PostgreSQL for development verification | Avoids production data and hosted-service cost; hosted environments require separate provisioning and approval |
| Single `globals.css` design system | Easy to maintain, but couples pages to CSS classes |
| Authenticated API routes resolve the verified session and owner for protected operations | Route coverage remains a release-review item; public endpoints must be explicitly identified |
| Mock conversation and deterministic planning by default; optional loopback Ollama | Cloud providers remain disabled pending separate privacy, consent, evaluation, and cost approval |
