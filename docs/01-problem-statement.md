# 01 — Problem Statement

## The problem

Most people default to the same three things every weekend — Netflix, takeout, or whatever pops up in their Instagram feed — not because they don't want to do more, but because the friction of actually planning something is too high.

The specific problems:

**1. Discovery is fragmented.**  
Events are scattered across Eventbrite, Ticketmaster, Facebook Events, Instagram, local blogs, and word of mouth. There's no single place that surfaces what's actually happening near you this weekend.

**2. Budget awareness is missing.**  
People frequently overspend on entertainment because they have no running tally of what they've already committed. "Is this worth the $30?" is hard to answer without context.

**3. Planning is effort-heavy.**  
Even once you find interesting events, turning them into a coherent weekend plan — accounting for your free time, travel, costs, and preferences — requires significant manual effort.

**4. There's no memory.**  
Most event apps are transactional. They don't track what you've done, what you liked, or help you grow your experiences over time.

---

## The solution

Escapade is a personal weekend companion that:

- **Discovers** activities from curated and user-provided sources, with live event integrations activated only after their provider and privacy review
- **Filters intelligently** by budget, category preferences, and availability
- **Builds feasible plans** using deterministic schedule and budget checks, with optional AI assistance behind explicit privacy and provider controls
- **Tracks spending** against a weekly budget goal so the user always knows where they stand
- **Builds over time** through goals, check-ins, a journal, and insights that show patterns and progress

---

## Target users

**Primary:** Urban 22–35-year-olds in mid-sized US cities (Detroit, Ann Arbor, Chicago, Cleveland, Grand Rapids) who want to do more with their weekends but feel stuck in a routine.

**Secondary:** Budget-conscious people who enjoy going out but regularly overspend or under-plan.

**Not the target:** Event organizers, venue owners, or people looking to plan events for groups (that's a different product category).

---

## Success metrics

| Metric | Definition |
|--------|-----------|
| Activation rate | % of signups who complete onboarding |
| 7-day retention | Users who log in at least once in days 2–7 |
| Planning rate | % of users who add at least one activity to the planner |
| Budget usage | % of users who set a weekly budget goal |
| AI usage | % of users who send at least one message to the AI Planner |
| Events discovered | Total events fetched/synced across all users per week |

---

## Competitive landscape

| Product | Strength | Why Escapade is different |
|---------|----------|--------------------------|
| Eventbrite | Massive event database | No budget tracking, no planning, no AI |
| Ticketmaster | Concert & sports strength | Transactional only, no curation |
| Google Maps | Great local discovery | Not event-focused, no budget layer |
| Fever | Curated experiences | Paid, limited cities, no personal budget |
| Bandsintown | Strong for live music | Single category only |

Escapade's edge: it combines real event data with personal budget awareness and AI planning in a single, cohesive experience.

---

## Product principles

1. **Real data only** — Events come from real APIs (Eventbrite, Ticketmaster), not fake or scraped content.
2. **Budget-first** — Every event should show cost clearly. Budget awareness is not an afterthought.
3. **Minimal friction** — Onboarding completes in under 2 minutes. The AI planner asks one question and delivers a full plan.
4. **Personal and persistent** — The app should remember preferences, past activities, and goals across sessions.
5. **Free forever** — Core features stay free. The product grows through value, not paywalls.
