# Escapade — Documentation Index

> Your weekend companion. Discover events, plan your time, and stay on budget — powered by AI.

**Live app:** [escapade-delta.vercel.app](https://escapade-delta.vercel.app)  
**Repository:** [github.com/ArjunOn/Escapade](https://github.com/ArjunOn/Escapade)  
**Stack:** Next.js 15 · TypeScript · Supabase · Prisma · Zustand · Tailwind CSS · Vercel

---

## Documents in this folder

| File | What it covers |
|------|---------------|
| [01-problem-statement.md](./01-problem-statement.md) | Why Escapade exists, who it's for, and what success looks like |
| [02-architecture.md](./02-architecture.md) | System design, data flow, tech stack rationale, and key architectural decisions |
| [03-features.md](./03-features.md) | Every feature — what it does, how it's built, key files, and edge cases |
| [04-design-system.md](./04-design-system.md) | Design tokens, typography, color system, component patterns, dark mode |
| [05-improvements.md](./05-improvements.md) | Honest assessment of what's missing, what's rough, and what should come next |
| [06-team-guide.md](./06-team-guide.md) | How to onboard, how to split work across teams, and how to delegate each workstream |

---

## Quick start (for new developers)

```bash
git clone https://github.com/ArjunOn/Escapade
cd Escapade
npm install

# Copy .env.local.example → .env.local and fill in credentials
# See 06-team-guide.md for the required environment variables

npm run dev
# → http://localhost:3000
```

### Required environment variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
DATABASE_URL=                    # Prisma / Supabase Postgres connection string
```

These are app runtime settings for an approved nonproduction Auth/database environment; do not use production credentials for local verification. The disposable verifier supplies its own synthetic Auth and database settings. The default local planner uses deterministic checks and a mock conversation provider; synthetic event fixtures need no provider keys. Cloud AI and live event-provider activation require separate approval and must not be enabled as part of routine local setup.

---

## Project structure (key directories)

```
src/
  app/              Next.js App Router pages
    page.tsx        Dashboard + landing page
    login/          Auth: sign in
    signup/         Auth: create account
    onboarding/     4-step new-user setup wizard
    discover/       Event browse + sync from APIs
    planner/        Weekly activity planner
    goals/          Short and long-term goals
    budget/         Expense tracking + budget management
    ai/             AI Planner chat
    insights/       Spending analytics
    journal/        Personal weekend journal
    saved/          Saved / bookmarked events
    api/            Server-side route handlers (events, weather, AI)
  components/
    layout/         Navbar, ShellWrapper, RouteGuard, MobileBottomNav
    features/       Domain-specific components (auth, budget, events, profile)
    ui/             Reusable primitives (Toast, DarkModeToggle, badges, etc.)
  contexts/         AuthContext — Supabase auth state
  lib/              Utilities, Supabase client, Prisma client, auth-service, types
  services/         recommendation-service, weather-service
  store/            Zustand global state (userProfile, expenses, activities, etc.)
  prisma/           Schema and migrations

docs/               This folder — project documentation
```
