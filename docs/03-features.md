# 03 — Features

A feature-by-feature breakdown: what each one does, how it was built, key files, and edge cases handled.

---

## 1. Authentication

**What it does:** Email + password sign-up and sign-in via Supabase Auth. Includes email confirmation support, duplicate email detection, forgot-password flow, and a descriptive error system.

**Approach:**
- A custom `AuthService` class wraps all Supabase auth calls in `src/lib/auth-service.ts`
- A custom `AuthError` class with a typed `code` field (`invalid_credentials`, `email_exists`, `network_error`, etc.) allows the UI to branch on error type without string matching
- `AuthContext` subscribes to `onAuthStateChange` and maintains global auth state in React
- `RouteGuard` wraps all pages and enforces authentication and onboarding requirements

**Key edge cases handled:**
- Supabase free tier returning 503 when project is paused → SDK throws `TypeError: Failed to fetch` (not returned as `{ error }`). Wrapped in try-catch, surfaced as `network_error`.
- Duplicate email with email confirmation OFF → Supabase silently returns the existing user with `identities: []`. Detected via `(data.user.identities?.length ?? 1) === 0`.
- Email confirmation ON → `signUp()` returns `{ user, session: null }`. `hasSession: false` is returned, signup page shows a "Check your inbox" screen instead of redirecting.
- `SIGNED_UP` auth event with null session (email confirmation ON) → explicitly skipped in `onAuthStateChange` to prevent `clearStore()` from firing.
- Setting `loading: true` in AuthContext during signUp → caused RouteGuard to unmount the form via its spinner. Fixed by removing the `loading: true` state mutation from signUp/signIn.
- Wrong password shows same Supabase error as unknown email (by design, prevents enumeration). Surfaced as "Incorrect email or password" with a "Forgot password?" link.

**Key files:**
- `src/lib/auth-service.ts` — all Supabase auth calls
- `src/contexts/AuthContext.tsx` — React auth state
- `src/components/layout/RouteGuard.tsx` — route protection
- `src/components/layout/ShellWrapper.tsx` — hides Navbar on auth/onboarding routes
- `src/app/login/page.tsx` — sign-in form + forgot-password flow
- `src/app/signup/page.tsx` — create-account form + email-sent screen

---

## 2. Onboarding

**What it does:** A 4-step wizard that collects the user's weekend vibe, budget style, interests, and location. Runs after signup, before the app dashboard is accessible.

**Approach:**
- 4 steps in a single page component with a `step` state
- Step 1: Vibe selection (multi-select cards: Outdoor, Social, Relaxation, Culture, Sports, Creative)
- Step 2: Budget tier (single-select: Budget-friendly, Balanced, Premium)
- Step 3: Interests (tag cloud of 22 predefined tags)
- Step 4: Location (free text and city quick picks, saved in the browser profile)
- On completion: `updateUserProfile()` saves to Zustand, `onboardingCompleted: true` is set, user redirected to dashboard
- RouteGuard enforces onboarding completion: any authenticated user with `onboardingCompleted === false` is redirected back to `/onboarding` regardless of what URL they try to access
- Navbar/sidebar are hidden during onboarding via ShellWrapper's `BARE_ROUTES` list

**Key files:**
- `src/app/onboarding/page.tsx`
- `src/components/layout/ShellWrapper.tsx` — suppresses Navbar for `/onboarding`
- `src/components/layout/RouteGuard.tsx` — enforces completion

---

## 3. Event Discovery

**What it does:** Browse real events near the user, synced from Eventbrite and Ticketmaster. Filter by category, date range, and cost. Save events to a bookmark list.

**Approach:**
- Events stored in Postgres via Prisma; served via `/api/events` route handler
- Sync button calls `/api/events/sync`, which fetches from Eventbrite and Ticketmaster APIs using the user's lat/lng and a 30-mile radius, then upserts to the database
- Category chips use the CSS color-coding system from `globals.css`
- Saved events stored as an array of IDs in Zustand (`savedEventIds`)
- Events display cost prominently; free events get a green "Free" badge

**Key edge cases:**
- If no events exist in the database, a clear empty state explains the sync flow
- External API errors are caught; partial results are still displayed

**Key files:**
- `src/app/discover/page.tsx`
- `src/app/api/events/route.ts` — GET (fetch events)
- `src/app/api/events/sync/route.ts` — POST (sync from Eventbrite + Ticketmaster)
- `src/app/saved/page.tsx`

---

## 4. Dashboard

**What it does:** The authenticated home screen. Shows a personalized greeting, key stats (budget remaining, planned activities, spent, events nearby), a budget progress bar, AI-personalized event recommendations, a list of nearby events, and an upcoming activities sidebar.

**Approach:**
- `getGreeting()` returns a time-of-day greeting with the user's first name
- Stats are computed from Zustand store on every render (no API call needed)
- Budget bar changes color at 70% (warning) and 90% (danger) thresholds
- "Picked For You" section uses `recommendation-service.ts` which scores events by matching the user's preference tags and available budget
- Nearby events are fetched from `/api/events` using the user's stored lat/lng
- Unauthenticated users see the `LandingPage` component instead of the dashboard

**Key files:**
- `src/app/page.tsx` — Dashboard + LandingPage
- `src/services/recommendation-service.ts` — scoring algorithm

---

## 5. Weekly Planner

**What it does:** A calendar-style view of the user's planned activities for the current week. Users can add, complete, and remove activities.

**Approach:**
- Activities stored in Zustand as `Activity[]` objects with date, time, title, cost, and category
- The planner groups activities by day of the week
- Completing an activity toggles `completed: true`; completed items show with strikethrough styling
- AddToPlannerModal lets users add events from the Discover page directly to the planner

**Key files:**
- `src/app/planner/page.tsx`
- `src/components/features/events/AddToPlannerModal.tsx`

---

## 6. Goals

**What it does:** Short-term and long-term experience goals. Users set goals (e.g., "Try 5 new restaurants", "Attend a jazz concert"), and check in to mark progress.

**Approach:**
- Goals stored in Postgres via Prisma, keyed by `userEmail`
- Two types: `short` (weekly/monthly) and `long` (multi-month)
- Progress is a 0–100 integer; completing a goal sets `completed: true`
- Check-in system increments progress
- Goal cards show a progress bar and days remaining to target date

**Key files:**
- `src/app/goals/page.tsx`
- `src/app/api/goals/route.ts`

---

## 7. Budget Tracker

**What it does:** Tracks the user's weekly entertainment spending against a budget goal. Shows a category breakdown and spending history.

**Approach:**
- Expenses stored in Zustand as `Expense[]` objects (amount, category, date, description)
- `weeklySavingsGoal` from Zustand is the weekly spending cap
- Expenses are filtered to the current week on display
- Category chart (Recharts pie chart) breaks down spending by category
- The sidebar budget widget in the Navbar is powered by the same Zustand state

**Key files:**
- `src/app/budget/page.tsx`
- `src/components/features/budget/BudgetTracker.tsx`

---

## 8. AI Planner

**What it does:** A chat interface where users can describe their upcoming weekend (free time, budget, mood) and receive a full, formatted plan built around real nearby events.

**Approach:**
- POST to `/api/ai` with conversation history
- System prompt includes: user preferences, vibes, location, current budget remaining, and the top 10 upcoming events from the database
- GPT-4 generates a streaming response; the client renders it incrementally
- Responses are formatted as markdown; `MarkdownContent` component renders headings, bold, italic, code, bullet lists, and dividers without external dependencies
- No tool calling — the AI reads event data through the system prompt, not via function calls

**Key edge cases:**
- Streaming response: `ReadableStream` + `TextDecoder` used in the API route to forward OpenAI's stream to the client
- If no events exist in the database, the AI is told "no events found" in the system prompt and responds accordingly

**Key files:**
- `src/app/ai/page.tsx` — chat UI + MarkdownContent renderer
- `src/app/api/ai/route.ts` — OpenAI streaming handler

---

## 9. Insights

**What it does:** Visual analytics of the user's spending and activity patterns over time.

**Approach:**
- Bar charts (Recharts) showing weekly spend by category
- Summary cards for total spent, most active category, and average cost per activity
- Data sourced entirely from Zustand (no extra API calls)

**Key files:**
- `src/app/insights/page.tsx`

---

## 10. Journal

**What it does:** A personal log where users can write reflections on their weekend activities.

**Approach:**
- Journal entries stored in Zustand as timestamped text entries
- Simple textarea UI with character count
- Entries are listed in reverse chronological order

**Key files:**
- `src/app/journal/page.tsx`

---

## 11. Weather Integration

**What it does:** Shows current and upcoming weather for the user's location on the dashboard and planner.

**Approach:**
- Uses Open-Meteo API (free, no API key required)
- User's lat/lng from Zustand is passed to `/api/weather`
- Returns current temperature, condition, and a 3-day forecast
- Falls back gracefully if lat/lng is not set

**Key files:**
- `src/app/api/weather/route.ts`
- `src/services/weather-service.ts`

---

## 12. Dark Mode

**What it does:** Full dark theme toggled by the user via a button in the Navbar.

**Approach:**
- `data-theme="dark"` attribute set on `<html>` element
- All CSS variables in `globals.css` have `:root` (light) and `[data-theme="dark"]` (dark) versions
- `DarkModeToggle` component reads from and writes to `localStorage` for persistence across sessions
- No flash on reload — the theme is applied synchronously via a `<script>` tag in the HTML head

**Key files:**
- `src/components/ui/DarkModeToggle.tsx`
- `src/app/globals.css` — CSS variable overrides for dark mode

---

## 13. PWA (Progressive Web App)

**What it does:** Escapade is installable on mobile as a PWA — users can add it to their home screen and use it like a native app.

**Approach:**
- `public/manifest.json` defines app name, icons, theme color, and display mode
- `apple-touch-icon` and related meta tags set in `layout.tsx` metadata
- Service worker not yet implemented (offline support is limited to Zustand cache)

**Key files:**
- `public/manifest.json`
- `src/app/layout.tsx` — appleWebApp metadata
