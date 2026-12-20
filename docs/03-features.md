# 03 — Features

A feature-by-feature breakdown: what each one does, how it was built, key files, and edge cases handled.

---

## 1. Authentication

**What it does:** Email + password sign-up and sign-in via Supabase Auth. Includes email confirmation support, duplicate email detection, forgot-password flow, and a descriptive error system.

**Approach:**
- A custom `AuthService` class wraps all Supabase auth calls in `src/lib/auth-service.ts`
- A custom `AuthError` class with a typed `code` field (`invalid_credentials`, `email_exists`, `network_error`, etc.) allows the UI to branch on error type without string matching
- `AuthContext` subscribes to `onAuthStateChange` and maintains global auth state in React
- `RouteGuard` permits the landing, authentication, callback, and public catalog routes; other routes require authentication and completed onboarding where applicable

**Key edge cases handled:**
- A hosted Auth endpoint that is paused or unavailable may produce `TypeError: Failed to fetch`; this is surfaced as `network_error`. Hosted Supabase behavior and pricing are not verified by the local Auth fixture.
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

**What it does:** Browse the active public event catalog and filter by text, category, date, radius, and listed price. Guests can browse without creating an account; saving an event or adding it to a personal plan requires sign-in.

**Approach:**
- Active catalog records are stored in Postgres via Prisma and served by the public, bounded `/api/events` read route.
- Opening or filtering Discover reads stored records only. Choosing a city in the Location box imports Ticketmaster's next 30 days within 50 miles of it, at most once a day per city, and shows times in that city's time zone. The city is kept for the browser tab, not in the profile. Source and freshness labels describe the stored catalog records; provider activation remains separately gated.
- The refresh control reloads the stored catalog. It does not trigger provider ingestion.
- Guests start in the fixed curated default region, can choose a city, do not need location permission, and do not see saved events, private activities, profile location, or budget information.
- Signed-in users can save catalog IDs in their account-scoped browser store and add listings to their owned planner.
- Listed prices retain their currency; an absent price is not represented as free.

**Key edge cases:**
- Empty and unavailable catalog results have separate UI states.
- Invalid geographic, date, radius, and cost query bounds are rejected by the API.
- Provider freshness or availability is labeled; no live event or reservation is implied.

**Key files:**
- `src/app/discover/page.tsx`
- `src/app/api/events/route.ts` — bounded public catalog read
- `src/lib/nearby-catalog.ts` — location and filter logic
- `src/lib/event-source.ts` — source and freshness display
- `src/app/saved/page.tsx` — signed-in saved events

---

## 4. Dashboard

**What it does:** The authenticated home screen. Shows a personalized greeting, key stats (budget remaining, planned activities, spending, and catalog event count), a budget progress bar, catalog-based recommendations, event listings, and an upcoming activities sidebar. The event feed uses a saved coordinate pair when one is available; otherwise it uses the curated default catalog region and does not claim that listings are nearby.

**Approach:**
- `getGreeting()` returns a time-of-day greeting with the user's first name
- Stats are computed from Zustand store on every render (no API call needed)
- Budget bar changes color at 70% (warning) and 90% (danger) thresholds
- "Picked For You" section uses `recommendation-service.ts` which scores events by matching the user's preference tags and available budget
- Catalog events are fetched from `/api/events` using valid saved coordinates or the curated default region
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

**What it does:** A planner interface for weekend requests and feasible itinerary drafts. A deterministic planner checks the schedule and budget; conversation text uses a local mock by default.

**Approach:**
- The client posts bounded conversation context to `/api/ai/plan-weekend` with the expected authenticated subject
- The route uses deterministic domain logic for itinerary feasibility and returns a server-issued draft for explicit approval
- Conversation responses use the mock provider by default. The optional Ollama path requires operator activation, a signed-in user's per-message opt-in, and an HTTP loopback origin
- Cloud AI providers are disabled in this build; there is no automatic cloud fallback
- The user reviews and approves a draft separately; model text cannot directly write planner or budget records
- Plans are charged to the active USD synced budget that ends first. Without one, drafts are shown but not saved
- Requests to change something are read in the browser by `src/lib/planner-commands.ts` and carried out at once: budget, spending, My Week, goals, journal, name, city, theme and pages. The reply says what changed and offers Undo (ADR-026). They are never sent to the planner service
- Discover's search offers "Ask AI" to signed-in people, which opens the planner with that text

**Key edge cases:**
- Provider failure falls back to the local mock; deterministic itinerary validation remains independent of the conversation provider
- Optional memory contains only user-saved interest labels, requires consent, and is excluded after revocation or expiry

**Key files:**
- `src/app/ai/page.tsx` — chat UI + MarkdownContent renderer
- `src/app/api/ai/plan-weekend/route.ts` — bounded planner request, deterministic draft, and explicitly gated conversation provider
- `src/services/ai-provider.ts` — mock and opt-in loopback provider boundary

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

**What it does:** Escapade provides a web app manifest and production-only service worker for a minimal offline fallback. Full private-page offline navigation is not implemented.

**Approach:**
- `public/manifest.json` defines app name, icons, theme color, and display mode
- `apple-touch-icon` and related meta tags set in `layout.tsx` metadata
- `public/escapade-sw.js` uses network-first navigation and caches only the script-free `/offline.html` fallback; API requests and private pages are not cached
- Planner activities, synced availability, synced preferences, and manual goal check-ins use a versioned, account-scoped IndexedDB queue and replay when their page is open and the network is available. Settings compare server revisions and goal progress compares the saved value; a stale draft remains visible until the owner chooses the current saved state or explicitly discards the draft. Browser-data exports include the pending operations without their account subject. Sync-device enforcement may require browser enrollment. Conflicts require user review.
- The page validates queued settings and planner activities before using or replaying them. Unsupported or malformed local records remain on the device, are not sent to the server, and can be explicitly discarded from the relevant settings or planner screen.
- Cached private-page navigation, background sync, and broader offline mutations remain open.

**Key files:**
- `public/manifest.json`
- `public/escapade-sw.js` and `public/offline.html` — public-only offline navigation fallback
- `src/app/layout.tsx` — appleWebApp metadata
- `src/components/layout/OfflineRegistration.tsx` — production service-worker registration
- `src/lib/planner-offline.ts` — versioned account-scoped planner queue
