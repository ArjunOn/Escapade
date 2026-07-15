# 06 — Team Guide

How to onboard, how work is structured, and how to split Escapade across multiple contributors or teams.

---

## Getting started (new developer setup)

### 1. Prerequisites

- Node.js 18+ and npm
- Git
- A Supabase account (free tier is fine)
- An OpenAI API key
- A Ticketmaster API key (free developer tier at developer.ticketmaster.com)
- An Eventbrite API key (free at eventbrite.com/platform)

### 2. Clone and install

```bash
git clone https://github.com/ArjunOn/Escapade
cd Escapade
npm install
```

### 3. Environment variables

Create a file called `.env.local` in the project root:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key

# Database (Prisma → Supabase Postgres)
DATABASE_URL=postgresql://postgres:your-password@db.your-project.supabase.co:5432/postgres

# AI
OPENAI_API_KEY=sk-...

# Event sources
TICKETMASTER_API_KEY=...
EVENTBRITE_API_KEY=...
```

For the `DATABASE_URL`, use the **connection string** from your Supabase project's Settings → Database → Connection string → URI. URL-encode the password (e.g., `@` becomes `%40`).

### 4. Run migrations

```bash
npx prisma migrate dev
```

This creates the `Event` and `Goal` tables in your Supabase Postgres instance.

### 5. Start the dev server

```bash
npm run dev
# → http://localhost:3000
```

### 6. Supabase dashboard

- Visit your project at app.supabase.com to check the Auth settings
- If email confirmation is enabled, users must verify before they can sign in
- The free tier pauses after 7 days of inactivity — restore by visiting the dashboard

---

## How the codebase is organized

```
src/
  app/              Pages (Next.js App Router)
  components/       React components
    layout/         App shell: Navbar, ShellWrapper, RouteGuard, MobileBottomNav
    features/       Domain components: auth, budget, events, profile
    ui/             Primitives: Toast, DarkModeToggle, badges, inputs
  contexts/         React context providers (AuthContext)
  lib/              Utilities, clients, types
    auth-service.ts Custom Supabase auth wrapper
    db.ts           Prisma client singleton
    supabase/       Supabase browser + server clients
    types/          TypeScript interfaces
    utils.ts        Shared helpers (cn, formatters)
    validation.ts   Email + password validation
  services/         Business logic services
    recommendation-service.ts  Event scoring
    weather-service.ts         Open-Meteo wrapper
  store/            Zustand store (global client state)
  prisma/           Schema + migrations
docs/               This documentation folder
public/             Static assets (icons, manifest.json)
```

---

## Team structure (how to split work)

Escapade can be divided into four workstreams when working with a team. These workstreams have minimal overlap and can be developed largely in parallel.

---

### Workstream A — Core Platform

**Owns:** Authentication, routing, layout, settings, database schema, API security

**Responsibilities:**
- AuthContext, RouteGuard, ShellWrapper
- `auth-service.ts` — all Supabase auth interactions
- Session validation middleware for API routes
- Supabase RLS policies
- Prisma schema management and migrations
- Environment setup, secrets management, CI/CD pipeline
- Staging environment setup

**Suggested team:** 1 backend engineer + 1 full-stack engineer

**Key files:** `src/contexts/`, `src/lib/auth-service.ts`, `src/lib/db.ts`, `src/components/layout/`, `prisma/`

---

### Workstream B — Events & Discovery

**Owns:** Event data pipeline, Discover page, Saved events, event sync cron job

**Responsibilities:**
- Eventbrite and Ticketmaster API integration
- `/api/events` and `/api/events/sync` route handlers
- Discover page UI (filters, sort, pagination, search)
- Saved events page
- Background sync job (cron or Vercel cron)
- Event deduplication logic
- Event data model in Prisma

**Suggested team:** 1 backend engineer + 1 frontend engineer

**Key files:** `src/app/discover/`, `src/app/saved/`, `src/app/api/events/`, `src/app/events/`

---

### Workstream C — Planning & Budget

**Owns:** Weekly Planner, Budget Tracker, Goals, Insights, Journal

**Responsibilities:**
- Moving Zustand state to database (multi-device sync)
- Planner calendar UI
- Budget entry, history, and progress bar
- Goals CRUD + progress tracking
- Insights charts (Recharts)
- Journal entry UI
- Expense categorization + auto-detect

**Suggested team:** 1 frontend engineer (heavy UI work) + 1 backend engineer

**Key files:** `src/app/planner/`, `src/app/budget/`, `src/app/goals/`, `src/app/insights/`, `src/app/journal/`, `src/store/`

---

### Workstream D — AI & Personalization

**Owns:** AI Planner, recommendation engine, onboarding, user preferences, weather

**Responsibilities:**
- AI chat UI and streaming response rendering
- OpenAI API integration and prompt engineering
- `recommendation-service.ts` — event scoring algorithm
- Onboarding wizard improvements
- Weather API integration
- User preference editing (Profile modal)
- Plan-saving: parse AI output → planner activities
- Conversation memory

**Suggested team:** 1 AI/ML engineer or full-stack engineer with LLM experience

**Key files:** `src/app/ai/`, `src/app/onboarding/`, `src/app/api/ai/`, `src/services/recommendation-service.ts`, `src/components/features/profile/`

---

## How features get built (suggested workflow)

1. **Read the docs** — Start with `01-problem-statement.md` and `03-features.md` for context on what's been built and why.
2. **Check the improvements** — `05-improvements.md` lists what's missing. New features should come from this list or from the product owner.
3. **Branch naming:** `feat/feature-name`, `fix/bug-description`, `chore/task-name`
4. **Commit style:** Use conventional commits: `feat: add event search`, `fix: auth error on paused project`, `chore: update dependencies`
5. **PRs:** Keep PRs focused on one feature. Reference the relevant section of these docs.
6. **Deploy:** Push to `main` → Vercel auto-deploys to production. No staging environment exists yet — this is a known gap.

---

## Common tasks

### Add a new page

1. Create `src/app/your-page/page.tsx` with `"use client"` if interactive
2. Add it to `NAV_ITEMS` in `src/components/layout/Navbar.tsx`
3. Add it to `MobileBottomNav.tsx` if it should appear in the bottom tab bar

### Add a new API route

1. Create `src/app/api/your-route/route.ts`
2. Add authentication check at the top (validate Supabase session from cookies)
3. Use `db` from `src/lib/db.ts` for database queries

### Add a new Prisma model

1. Edit `prisma/schema.prisma`
2. Run `npx prisma migrate dev --name add-model-name`
3. Prisma client is auto-regenerated; import `db` from `src/lib/db.ts`

### Change a design token

1. Edit `src/app/globals.css` — update the `:root` variable (light mode) and `[data-theme="dark"]` override
2. The change propagates everywhere the token is used

### Add a new category color

1. Add `--color-newcat: #hexcolor;` in `:root` in `globals.css`
2. Add `.chip-newcat { background: lightversion; color: var(--color-newcat); }` in globals.css
3. Add the dark mode override in `[data-theme="dark"]`
4. Add the mapping to `CATEGORY_COLORS` in `src/app/page.tsx` and `getCategoryChipClass()`

---

## Troubleshooting

| Problem | Cause | Fix |
|---------|-------|-----|
| `Failed to fetch` on auth | Supabase project paused | Visit app.supabase.com → restore project |
| Prisma connection error | DATABASE_URL wrong or project paused | Check .env.local + Supabase status |
| No events on Discover | Database is empty | Click "Sync Events" on the Discover page |
| AI Planner not responding | OPENAI_API_KEY missing or quota exceeded | Check .env.local + OpenAI dashboard |
| Build fails on Vercel | Missing environment variable | Add to Vercel dashboard → Settings → Environment Variables |
| Auth redirect loop | `onboardingCompleted` not set | Check Zustand store in browser DevTools |

---

## Handoff checklist

Before handing a workstream to a new developer:

- [ ] They have all required API keys and can run the app locally
- [ ] They've read `01-problem-statement.md` and understand the user problem
- [ ] They've read `02-architecture.md` and understand the data flow
- [ ] They've read the relevant feature in `03-features.md`
- [ ] They've read `05-improvements.md` to know what's intentionally deferred
- [ ] They've created a `.env.local` from the values above
- [ ] They can sign up, complete onboarding, and discover events in the local app
