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
        ├── /api/weather    → Open-Meteo (free, no key)
        ├── /api/ai         → OpenAI GPT-4 (streaming)
        └── /api/goals      → Prisma → Supabase Postgres

External services:
  ├── Supabase             → Auth + Postgres database
  ├── Prisma ORM           → Type-safe DB queries
  ├── OpenAI API           → AI Planner chat
  ├── Eventbrite API       → Event discovery
  ├── Ticketmaster API     → Event discovery
  ├── Open-Meteo API       → Weather (free, no API key)
  ├── Nominatim            → Geocoding (free, no API key)
  └── Vercel               → Hosting + deployment
```

---

## Tech stack decisions

### Next.js 15 (App Router)
Chosen for file-system routing, React Server Components, streaming, and first-class Vercel deployment. The App Router's layout nesting is used for the app shell (Navbar, sidebar, RouteGuard).

### Supabase
Provides: managed Postgres, row-level security, email/password auth, magic links, and real-time subscriptions (not yet used). The free tier works for MVP; the 7-day inactivity pause is the main gotcha at this scale.

### Prisma ORM
Type-safe query builder on top of the Supabase Postgres connection. Schema lives in `prisma/schema.prisma`. Migrations run via `npx prisma migrate dev`. Prisma client is exported as `db` from `src/lib/db.ts`.

### Zustand (persisted)
All client-side state — user profile, expenses, activities, goals, saved events, planner items — is stored in a single Zustand store (`src/store/index.ts`) and persisted to `localStorage`. This gives:
- Zero database reads for most interactions
- Instant UI without loading states for personal data
- Full offline capability for reading previously loaded data

The tradeoff: data lives in the browser. Multi-device sync requires a proper database sync layer (see improvements).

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
    - Unauthenticated → /login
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
User opens /discover or dashboard
  │
  ├── Fetch from /api/events (GET)
  │     └── Prisma query to Event table in Supabase Postgres
  │
  └── If no events: user clicks "Sync Events"
        └── POST /api/events/sync
              ├── Fetch from Eventbrite API (lat/lng + radius)
              ├── Fetch from Ticketmaster API (lat/lng + radius)
              ├── Deduplicate by external ID
              └── Upsert to Prisma Event table
```

Events are stored once in the database and served to all users. The sync is manual (a button) — there's no background job yet.

---

## AI Planner flow

```
User types a message in /ai
  │
  └── POST /api/ai (streaming)
        ├── Build system prompt with:
        │     - User preferences, vibes, location
        │     - Upcoming events from database (top 10 nearby)
        │     - Current budget remaining
        │     - User's stated availability
        ├── Stream response from OpenAI GPT-4
        └── Client renders streaming markdown incrementally
```

The AI agent has read-only access to events and budget data. It does not write to the database — it only generates a text plan.

---

## State management

```
Zustand store (src/store/index.ts):
  userProfile       { name, location, lat, lng, preferences, vibes, budgetTier,
                      weeklySavingsGoal, onboardingCompleted }
  expenses          Expense[]   — weekly spending log
  activities        Activity[]  — planner items
  goals             Goal[]      — short and long-term goals
  savedEventIds     string[]    — bookmarked event IDs
  availabilityWindows Window[] — free time slots for AI planning
  currentUserEmail  string      — keyed for multi-user localStorage
```

On login: `syncStore(email)` keys all data to the current user's email.  
On logout: `clearStore()` wipes all client state.

---

## Database schema (key models)

```prisma
model Event {
  id            String   @id @default(cuid())
  externalId    String   @unique
  title         String
  description   String?
  startDateTime DateTime
  endDateTime   DateTime?
  locationName  String?
  latitude      Float?
  longitude     Float?
  cost          Float    @default(0)
  isFree        Boolean  @default(false)
  imageUrl      String?
  url           String?
  category      String?
  sourceName    String   // "Eventbrite" | "Ticketmaster"
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
}

model Goal {
  id          String   @id @default(cuid())
  userEmail   String
  title       String
  type        String   // "short" | "long"
  category    String?
  targetDate  DateTime?
  completed   Boolean  @default(false)
  progress    Int      @default(0)
  createdAt   DateTime @default(now())
}
```

---

## Deployment

- **Platform:** Vercel (automatic deploys on push to `main`)
- **Environment:** Production uses Supabase free tier (must visit dashboard to un-pause if inactive 7+ days)
- **Build command:** `npm run build` (Next.js)
- **Region:** Auto (Vercel Edge Network)
- **No CI/CD pipeline:** Currently relies on Vercel's GitHub integration

---

## Key architectural decisions and tradeoffs

| Decision | Tradeoff |
|----------|----------|
| Zustand + localStorage for user data | Fast UX, but no multi-device sync |
| Manual event sync (button) | Simple, but events go stale without background jobs |
| Supabase free tier | Zero cost, but 7-day pause if inactive |
| Single `globals.css` design system | Easy to maintain, but couples pages to CSS classes |
| No server-side session checks in API routes | Simpler, but any API caller can read events |
| OpenAI GPT-4 for AI Planner | Best quality, but expensive at scale |
