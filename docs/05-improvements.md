# 05 — Room for Improvements

An honest assessment of what's missing, what's rough, and what should be built next. Organized by area.

> This document began as a v0.1 snapshot. Its findings may be stale; use `PROJECT_STATUS.md` and `DEVELOPMENT_PROGRESS.md` for current implementation evidence before acting on a listed gap.

---

## Authentication & Security

**Ongoing: route authorization and release coverage**

Protected handlers must resolve the verified Auth subject to an application account and check ownership for every operation. Local two-account and database evidence is recorded in `DEVELOPMENT_PROGRESS.md`; deployed identity and full release coverage remain open.

**Ongoing: abuse controls**

Cloud AI and event-provider calls are disabled by default. Review authentication, request bounds, and operator endpoints as each feature advances. Hosted rate limiting and abuse monitoring require a reviewed deployment design; do not add a paid service by default.

**Ongoing: hosted policy verification**

Disposable database policy tests cover locally configured account isolation. Hosted database roles and policies still require release verification; email is not an authorization identity.

**Improvement: Refresh token handling**  
The current auth error handling swallows refresh token errors silently. Add explicit handling for `token_expired` and surface a friendly "session expired, please sign in again" message.

---

## Data & State

**Missing: Multi-device sync**  
All personal data (expenses, activities, goals, planner items) lives in Zustand + localStorage. If a user logs in on a second device, they start fresh. The fix is to sync user data to the database on writes and fetch it on login.

**Missing: Background event sync**  
Events go stale because sync is manual (triggered by a button click). A Vercel cron job or background worker should re-sync events weekly per city, ensuring the database is always fresh.

**Missing: Event deduplication across syncs**  
The current deduplication uses `externalId`. If an event appears on both Eventbrite and Ticketmaster, it's stored twice with different IDs.

**Missing: Expense persistence**  
Expenses are in Zustand (localStorage only). They don't survive a localStorage clear or a different browser. Move expenses to the database.

**Improvement: Goals progress automation**  
Currently, goal progress is manually incremented. It should automatically update when a user checks in to an event that matches the goal's category.

---

## Event Discovery

**Missing: Location-aware search (beyond synced city)**  
The app only searches events near the user's onboarding city. If a user travels or changes location, they need to manually update their location in Settings. Add a "Search near me" button that uses the browser geolocation API.

**Missing: Date-range filtering in the API**  
The `/api/events` route returns events sorted by date but doesn't support filtering by specific date ranges. A user can't say "show me events only this Saturday."

**Missing: Full-text event search**  
Users can't search for events by name or keyword. Add a search field that queries the database with `ILIKE` on title and description.

**Improvement: Richer event data**  
Many events from Eventbrite and Ticketmaster lack images or detailed descriptions. Show a placeholder gracefully and consider adding a "scrape event page for details" fallback for events with URLs.

---

## AI Planner

**Open: richer conversational editing**

The planner already creates a server-issued structured draft that the owner can review, edit by selecting items, and approve after server-side revalidation. More natural-language draft edits and broader agent actions remain open and must preserve that approval boundary.

**Open: broader purpose-scoped memory**

The implemented memory path stores only explicitly saved interest labels, requires consent, and supports deletion and revocation. Chat history, reflections, and provider content are not collected as memory. Any broader memory design needs purpose, consent, retention, export, and deletion rules before implementation.

**Open: permission-checked consumer tools**

The planner uses deterministic checks and a server-issued draft that the owner must approve. Broader agent tools need a registered allowlist, purpose-specific authorization, bounded inputs, revalidation, and explicit confirmation for consequential actions. Do not add provider-specific function calling as an authorization mechanism.

**Provider boundary and evaluation**
Cloud AI providers are disabled in this build, and local planning does not require provider credentials. Any future cloud provider requires separate approval for consent, data handling, retention, evaluation, quotas, and cost controls before implementation or activation. Do not add automatic cloud fallback.

---

## Budget & Insights

**Missing: Expense categories auto-detection**  
When a user adds an expense, they manually choose the category. Auto-suggest based on event type when adding from the planner.

**Missing: Weekly vs. monthly budget modes**  
The current budget is weekly. Many users think in monthly terms. Add a monthly budget mode with a week-over-week breakdown.

**Missing: Export**  
No way to export spending history to CSV or PDF. Useful for users who track finances elsewhere.

**Improvement: Smarter insights**  
The Insights page shows static charts. It should surface actionable observations like "You spent 40% more on food this week than last week" or "You've stayed under budget 3 weeks in a row."

---

## Onboarding

**Missing: Location auto-detection**  
Step 4 (location) asks for a city name. It should offer a "Use my current location" button that calls the browser geolocation API.

**Missing: Onboarding skip/edit**  
There's no way to skip onboarding or go back to edit it later without going through Settings. The profile modal should replicate the onboarding flow.

**Improvement: More interest options**  
The 22 interest tags are fixed. Add the ability to type custom interests.

---

## Performance

**Missing: Image optimization for event cards**  
Event images from Eventbrite and Ticketmaster are external URLs. Wrap them in Next.js `<Image>` with a whitelist of allowed domains for automatic optimization.

**Missing: Pagination for event lists**  
The Discover page loads all events at once. Add pagination or infinite scroll once the database grows beyond a few hundred events.

**Missing: Database connection pooling**  
The Prisma client is re-created on every API call in a serverless environment. Use Prisma Accelerate or PgBouncer for connection pooling.

---

## UX & Polish

**Missing: Toast notifications for more actions**  
Many actions (saving an event, completing a goal, adding an expense) happen silently. Add toast confirmations so users know their action was registered.

**Missing: Keyboard navigation**  
The onboarding vibes and interests selections don't support keyboard input. Full keyboard accessibility is needed for WCAG compliance.

**Missing: Empty state illustrations**  
Empty states currently use text descriptions. Add subtle illustrations (SVG) to make empty states more visually engaging and directive.

**Improvement: Onboarding animation**  
Step transitions in the onboarding wizard are abrupt. Add a slide/fade animation between steps.

**Missing: Mobile experience refinements**  
The app uses a bottom navigation bar on mobile. Some features (like the AI Planner chat) don't handle the mobile keyboard appearing and pushing content off screen.

---

## Infrastructure

**Missing: Monitoring and error tracking**  
No error tracking is set up (e.g., Sentry). Errors on the client and server are invisible to the developer.

**Missing: Analytics**  
No analytics events are tracked (e.g., Mixpanel, PostHog). Success metrics from `01-problem-statement.md` can't be measured.

**Missing: Staging environment**  
There's only one environment (production). Add a staging Vercel deployment connected to a separate Supabase project for safe testing.

**Supabase free tier: project pause risk**  
Free-tier Supabase projects pause after 7 days of inactivity. Any production traffic requires visiting the Supabase dashboard to restore the project. Upgrade to the Pro tier ($25/month) to remove this risk.
