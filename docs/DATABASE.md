# Logical database blueprint (not a migration)
Physical schema, actual keys, constraints and data mapping require local inventory. Preserve legacy CUIDs; map app user id to unique auth_user_id, no assumption of equality. New IDs UUID where appropriate. All user records carry an explicit owner/profile or scope with foreign keys; membership grants separately checked. Timestamps timestamptz, IANA timezone, exact minor units bigint or numeric, ISO currency, validated JSONB only for flexible metadata. Record versions for concurrency. Index ownership + date/status, unique external provider keys; search/spatial/vector indexes only when justified. Separate migration and runtime roles, no privileged client credentials. API-first authorization; RLS on exposed tables and defense in depth, no assumption Prisma inherits JWT context.

## Target entities by domain (logical)
| Domain | Tables |
|---|---|
| identity/privacy | users, profiles, user_preferences, user_interests, roles, role_grants, devices, consent_records, account_deletion_requests |
| family | households, household_members, guardian_relationships, age_assurance_records, guardian_permissions, family_budgets, family_activity_permissions |
| discovery | categories, activities, activity_categories, activity_tags, venues, event_instances, providers, external_records, price_quotes, saved_activities, activity_feedback, ingestion_runs |
| planning | calendars, availability_rules, availability_exceptions, itineraries, itinerary_members, schedule_items, schedule_allocations, recurrence_rules, external_calendar_events, itinerary_revisions |
| finance | budgets, budget_categories, budget_allocations, expenses, expense_categories, expense_splits, savings_goals, savings_contributions, financial_connections, imported_transactions, transaction_matches, exchange_rate_snapshots, financial_forecasts |
| business/marketplace | organizations, organization_members, business_locations, listings, listing_prices, inventory_slots, reservation_holds, reservations, reservation_items, payment_attempts, refunds, payment_events, promotions, reviews, disputes |
| social | connections, groups, group_members, group_invitations, communities, community_members, conversations, conversation_members, messages, polls, poll_options, poll_votes, shared_experiences, blocked_profiles, reports, moderation_cases |
| growth | goals, goal_activities, goal_progress, habits, habit_checkins, achievement_definitions, user_achievements, challenges, challenge_members, experiences, journal_entries, journal_attachments |
| analytics | analytics_events, personal_metrics, aggregated_metrics |
| intelligence | agent_definitions, agent_permissions, ai_sessions, ai_messages, memory_records, memory_embeddings, recommendations, recommendation_feedback, agent_runs, agent_tool_calls, action_proposals, action_approvals, model_usage, prompt_versions, evaluation_results |
| automation/integration | workflow_definitions, user_workflows, workflow_runs, workflow_steps, scheduled_jobs, outbox_events, processed_events, integration_connections, sync_operations, sync_change_log, sync_cursors, sync_conflicts, notification_preferences, notifications |
| governance | audit_logs, feature_flags, regional_feature_policies, data_retention_policies |

## M1 relationships/invariants
Auth identity 1:1 app user (unique mapping); user 1:N authorized profiles; profile 1:N itineraries/budgets/goals/expenses/journals; itinerary 1:N schedule items; activity 1:N schedule items; optional event occurrence references catalog activity/venue. Budget 1:N allocations; expense allocation settlement atomic to avoid double counting. Remaining = total - actual - outstanding commitments. Reject mixed currency unless explicit conversion snapshot, drafts not charged. End > start; blocking intervals [start,end), concurrent overlap prevention, DST tests. User-defined activity private by default. Goal links to scheduled items; experience optional linked to completion; journals private by default. Membership not blanket access. Idempotency keys scope to actor and operation; replay matching request only. Provider webhooks unique, signed and reconciled. Offline high-impact actions not executed automatically; permissions rechecked on sync. Revocation propagates and tombstones are scoped. Retention/deletion extends to embeddings, backups according to documented policy.

## Migration gate
Inspect a target's schema, migration status and legacy data shape without dumping sensitive rows before applying migrations there. Back up eligible data, stage and validate backfills, test restore and document rollback or forward repair. Use one canonical application migration history; do not create competing Prisma/Supabase edits. The blueprint itself does not authorize migration of a shared or production database.


## Verified local baseline

The first migration creates the schema represented by the existing Prisma model. It has been applied only to a fresh synthetic database. For an existing installation, inspect the schema and migration history before deciding how to baseline it. A matching empty migration history by itself is insufficient evidence to apply or mark the baseline.

From the repository root on Windows, run:

```powershell
./scripts/verify-local-database.ps1 -PostgresBin 'C:/Program Files/PostgreSQL/16/bin' -ScratchRoot '..'
```

Use an existing scratch directory outside the repository. The script creates a fresh cluster and binds only to loopback, applies and replays migrations, checks for schema drift, and verifies a synthetic record after dump and restore. It stops the server and leaves the synthetic artifacts in the scratch directory. The test uses loopback trust authentication for its isolated fixture cluster only.


The second migration adds a nullable, unique `User.authUserId` for the verified Supabase subject. The application primary key continues to own domain records. A legacy row stays unmapped until a trusted source establishes its link. An email address alone is insufficient evidence for linking. The disposable fixture checks multiple unmapped rows, uniqueness of mapped subjects, and preservation of the mapping and goal ownership through restore. Profile and goal routes now resolve the subject against this column. Before a shared cutover, establish a trusted link for each existing account whose data should remain accessible. Keep ambiguous accounts unmapped. Verification against real Supabase Auth remains open.

## Budget ledger

The additive budget ledger stores a period with one currency and a bigint limit. Commitments and expenses inherit the period currency. The composite reference requires a settlement expense and its commitment to belong to the same period, and the unique settlement key prevents duplicate expenses for that commitment. The server resolves the owner before settlement. Legacy BudgetLog and browser records are unchanged pending reconciliation.

## Exact catalog prices

`ExternalEvent.costMinor` and optional `costMaxMinor` store integer minor units with the listing currency. The current local migration preflights legacy float rows, converts only finite, nonnegative, correctly scaled, ordered and supported prices, then removes the old float columns. It fails atomically when a priced row has an unsupported currency, excess precision, a reversed range or an amount outside the bigint range. The migration was verified against synthetic legacy rows and a disposable database only; no existing shared or production database was inspected or changed. Before applying it to any such target, inspect the migration history and legacy row shape, back up, and resolve every preflight failure explicitly rather than silently rounding it.

Durable planner slots use an owner-scoped exclusion constraint over half-open timestamp ranges. The migration enables the PostgreSQL btree_gist extension. Verify extension availability and required migration privileges on each target before applying it. Existing Activity and PlannedActivity records remain unchanged.
