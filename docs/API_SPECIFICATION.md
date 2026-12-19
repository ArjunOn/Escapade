# Proposed API contract inventory (not OpenAPI yet)
Version /api/v1, JSON, cursor pagination, verified authentication, policy checks, validated inputs and response schemas, stable errors (code/message/requestId), version/conditional mutation, idempotency for retryable operations. Monetary minor units encoded as decimal strings. Never trust owner IDs supplied by caller; resolve authorized profile from authenticated context.

JSON mutation routes parse request streams with byte limits and return HTTP 413 before parsing oversized bodies. Current limits include 4 KiB for `/api/user/profile`, `/api/v1/activities`, `/api/v1/integrations/availability`, `/api/v1/budgets`, `/api/v1/account/deletion-request`, `/api/events/ingest`, `/api/v1/reservations`, budget commitments and category edits, planner devices, and group itinerary changes; 8 KiB for planning-group membership; 16 KiB for budget expenses, planner slot create/edit, and planner itinerary approval; and 32 KiB for group expense allocations. Other bounded endpoints retain their operation-specific limits described below.

| Domain | Representative routes |
|---|---|
| identity | GET /me; PATCH /profiles/:id; GET/PUT /preferences |
| discovery | GET/POST /activities; GET /activities/:id; POST /activities/:id/save; GET /events |
| planning | GET /availability; POST /itineraries; GET /itineraries/:id; POST /itineraries/:id/items; PATCH/DELETE /schedule-items/:id; POST /itineraries/:id/validate |
| finance | GET/POST /budgets; POST /expenses; GET /budgets/:id/summary; POST /savings-goals |
| growth | POST /goals; POST /experiences; POST /journals |
| AI | POST /ai/chat; POST /ai/itineraries; GET /ai/memory; DELETE /ai/memory/:id; POST /actions/:id/approve |
| social | POST /groups; POST /groups/:id/invitations; GET /groups/:id/availability |
| marketplace | GET /listings; POST /reservation-holds; POST /reservations; POST /reservations/:id/cancel; POST /payments/checkout |
| privacy/sync | GET /consents; PUT /consents/:purpose; POST /data-exports; POST /account-deletion; POST /sync/push; GET /sync/pull |

Generate reviewed OpenAPI per slice. Proposal approval binds actor, payload hash, expiry, and fresh policy/budget/availability checks; approval is not carte blanche. Error contract distinguishes invalid, denied, conflict, dependency unavailable and rate-limited without leaking other users' records.

## Current goal and profile writes

The current unversioned goal creation, goal update, and profile update routes return HTTP 400 for malformed JSON or invalid mutation fields. Goal progress and target values use finite JSON numbers in these legacy routes. A target must be positive and progress may be zero. A deadline is a calendar date, a timestamp with an explicit offset, or null to clear it. Profile names and goal text fields are trimmed and bounded. Ownership comes from the verified server session.

Manual goal updates can send `expectedCurrentValue` alongside `currentValue`. The server changes active, owned, manually tracked goals only when progress still matches that value. If progress or status changed, the response is HTTP 409 with `goal_progress_changed`. Refresh the goal before retrying.

`PATCH /api/goals/{id}` optionally accepts `X-Escapade-Subject`; when present it must match the authenticated Supabase subject or the route returns HTTP 403 with `session_changed`. All PATCH responses are private and `no-store`. Browser goal check-ins queue a version-1 account-bound operation before sending the compare-and-set update. On a stale response, the client reads the owner's current goals: an exact matching target is treated as an uncertain successful replay, while different or missing state remains a visible conflict until the owner explicitly discards the local draft.

## Budget commitment settlement

POST /api/v1/budgets/{id}/expenses settles one existing commitment in an owned budget period. Send commitmentId, a positive amountMinor decimal string, and occurredAt as a UTC timestamp with milliseconds. The optional category uses the same rules as direct expenses. The amount is in the period currency. A successful first request returns 201. Replaying the original normalized settlement returns the current expense with 200, including any subsequent category edit. Changing the original amount, timestamp or category returns 409. The period uses an inclusive start and exclusive end. A missing or foreign-owned commitment returns 404.

## Budget periods and summaries

POST /api/v1/budgets creates a period for the verified application account. Send currency as a three-letter uppercase code, limitMinor as a nonnegative decimal string, and startsAt and endsAt as UTC timestamps with milliseconds. The start must precede the end. An identical retry returns the same period with 200. A different limit for the same owner, time range, and currency returns 409.

GET /api/v1/budgets/{id}/summary returns the period plus spentMinor, outstandingMinor, and remainingMinor as decimal strings. Remaining is the limit minus recorded expenses and unsettled commitments. It can be negative. Missing and foreign-owned budgets both return 404.

The summary also returns `pace`. For an active period at least 24 hours old with incurred spending, `pace.projectedMinor` extrapolates expenses incurred so far across the full period, rounded up in exact minor units. Future-dated expenses and outstanding commitments are outside this estimate. Other periods return `pace: null`. The summary includes up to 25 category totals ordered by spending, with exact `spentMinor` strings and a null category for uncategorized expenses. These values come from one database snapshot.

GET /api/v1/budgets returns up to 25 owned periods in ID order. Pass the previous nextCursor as after to continue. Unmapped sessions receive an empty list.

POST /api/v1/budgets/{id}/commitments accepts operationId (a client-generated key) and amountMinor (a nonnegative decimal string in the budget currency). Reusing a key within a period with the same amount returns the existing commitment. Changing that amount with the same key returns 409. Missing and foreign periods both return 404. The summary reflects an over-budget commitment as a negative balance, allowing the ledger to represent planned costs accurately.

GET /api/v1/budgets/{id}/commitments returns owned commitments in pages of 25. The response reports outstanding, settled, or cancelled status and an exact amountMinor string. Continue with after and the returned nextCursor.

DELETE /api/v1/budgets/{id}/commitments/{commitmentId} cancels an outstanding commitment. Repeating a successful cancellation returns 204. Cancelling a settled commitment returns 409. Missing commitments and foreign-owned commitments return 404. Cancelled commitments stay in history and no longer reduce available funds.

## Durable planner slots

POST /api/v1/planner/slots accepts operationId, title, startsAt, endsAt, and timeZone. The timestamps are UTC instants with milliseconds. timeZone is a named IANA timezone used for display and interpretation. Adjacent half-open intervals are allowed, and overlapping slots for one owner return 409. Replaying an identical operation returns 200 and the same slot ID. A changed request using the same operationId returns 409.

GET /api/v1/planner/slots lists up to 50 active slots that overlap the requested owner-scoped range. Supply from and to as UTC timestamps with milliseconds, with a maximum span of 31 days. Results sort by start time and ID. Send nextCursor as after for the next page.

GET /api/v1/planner/calendar exports owned, non-cancelled slots in the same range as a private iCalendar attachment. It includes titles, UTC times, and stable opaque event identifiers. The endpoint excludes private reflections, budget data, and raw planner identifiers. Use `mode=busy` to export merged busy times clipped to the requested range. These events use the generic title Busy and identifiers derived from their intervals. The busy export omits activity titles and slot identifiers. An empty range returns 404 and a range with more than 1,000 matching slots returns 422.

Calendar import previews files locally and supports up to 100 preview events per file and 256 KiB. Selected events go through the account-bound planner queue and slot API. Stable operation IDs derived from the event UID and each additional occurrence deduplicate repeated imports for the same account. Explicit `RDATE` values add separately selectable dates. Timed `RDATE;VALUE=PERIOD` instances can specify an end or duration, including for an existing occurrence. `EXDATE` values still exclude those instances. Daily, weekly, monthly, and yearly `RRULE` series support `INTERVAL` and require either `COUNT` or inclusive `UNTIL`, with at most 100 generated dates per series. Daily rules can filter by unnumbered weekdays using BYDAY. The filter applies after the interval and before counting occurrences. Daily, weekly, and monthly rules can filter occurrences by `BYMONTH` without resetting the interval. Yearly rules can select months using `BYMONTH` and can use `BYDAY` or `BYMONTHDAY` within those months. Without a day filter, these rules keep the original day of the month. Weekly `BYSETPOS` selects from the matching local dates in each week, using `WKST` when supplied. Yearly `BYSETPOS` selects positions across all matching dates in the selected months of each year. Files that exceed the combined recurrence expansion limit are rejected before preview. Single occurrences can be moved or cancelled with a matching `RECURRENCE-ID`. Moves retain the original import identifier and require a replacement start and end or duration. `EXDATE` takes precedence. Imports remain create-only, so an already imported occurrence must be edited or cancelled in the planner. A RECURRENCE-ID with RANGE=THISANDFUTURE applies a timing change or cancellation from that original occurrence onward. Moved occurrences keep their original import identity. Explicit overrides retain precedence, and exclusions still suppress the corresponding occurrence. Other rule fields and frequencies and provider-specific timezone definitions require additional support.

Weekly rules also accept a list of weekdays in `BYDAY` and a week start in `WKST`, which defaults to Monday. The start date must fall on a selected weekday.

Monthly rules accept weekdays in `BYDAY`, including ordinal weekdays such as `2TU` or `-1FR`. When combined with `BYMONTHDAY`, an occurrence must satisfy both fields. An optional `BYSETPOS` selects positions in the monthly results, such as the last weekday when paired with a Monday–Friday filter.

Monthly rules repeat on the start date’s day of the month by default. The optional `BYMONTHDAY` list can select multiple dates, including negative offsets such as `-1` for the last day. The start date must match the list. Yearly rules repeat on the same month and day. Both support `INTERVAL`, `COUNT`, and `UNTIL` under the same limits. Missing dates such as February 29 in non-leap years do not count toward `COUNT`. A generated start time that is missing or ambiguous during a clock change is also skipped without consuming the count.

All-day events and timed events without a zone use the browser’s time zone, shown in the preview. All-day events end at an exclusive local midnight set by the end date or a whole-day or week duration. If both are absent, they end at the next local midnight. Timed event durations advance by calendar days or weeks before adding elapsed hours, minutes, or seconds. Skipped and ambiguous local boundaries are rejected.

DELETE /api/v1/planner/slots/{id} cancels an owned slot and releases its time. Repeated cancellation returns 204. Missing and foreign slots return 404. A cancelled slot is retained for replay protection. POST with its original operationId returns 409.

Budget commitment creation accepts an optional plannerSlotId. The active slot must belong to the same owner and fit entirely inside the selected budget period. One active commitment can link to a slot across all periods. Cancelling the commitment releases the link for a new operation. Listing commitments includes plannerSlotId when available.

Each listed planner slot has a budget field. It is null when there is no active linked commitment. Otherwise it contains exact planned amountMinor, currency, and a settled boolean derived from the owner's ledger.

POST /api/v1/planner/itineraries applies an explicitly approved draft to an owned synced USD budget. The request body is capped at 16 KiB; larger requests return 413 before JSON parsing. Send budgetId, operationId (UUID), and up to six draft items with eventId, title, startsAt, endsAt, and amountMinor. The server reloads current catalog records and the exact budget, and PostgreSQL rechecks overlaps at insertion. The whole set of slots and commitments is saved together or rolled back. An identical retry returns 200 after the first 201. Changed catalog details, insufficient budget, or conflicts return 409.

AI Planner accepts a nonempty message of up to 2,000 characters and up to six history entries with user or assistant roles. User history entries have the same limit, and assistant entries allow up to 8,000 characters. Invalid conversations return HTTP 400. Request bodies larger than 256 KiB return HTTP 413 before JSON parsing.

AI Planner sends `X-Escapade-Subject` with the session it used to collect browser context. An empty value represents a guest. If the verified session differs, the planner returns HTTP 403 with `session_changed` before using that context.

Explicit USD caps in a planner prompt can lower the available budget. Amounts use decimal dollars without grouping separators, and phrases such as `under $30` exclude that exact amount.

For an eligible signed-in draft, the planner returns an `approvalId` bound to the owner, budget, and original catalog items. Use it as `operationId` within 15 minutes for the initial save. The approval UI lets users omit activities and shows the exact selected total. Initial approval accepts a nonempty, unmodified subset. Retries preserve the same selection and ID. An identical completed request can replay after draft expiry when its saved slots and commitments are still valid. Requests may bind the verified session with `X-Escapade-Subject`.

Planner availability and preferences require a verified session and a matching `X-Escapade-Subject` on reads and updates. Responses use `Cache-Control: private, no-store`. Update bodies are bounded to 8,192 bytes for availability and 16,384 bytes for preferences.

GET /api/v1/planner/calendar accepts the planner week from and to timestamps. Optional reminderMinutes can be 15, 30, or 60 and adds a display alarm to incomplete events whose trigger time remains in the future. Reminder alarms are local to the exported calendar file. Duplicate or unsupported reminder values, and reminders combined with mode=busy, return 400. Calendar downloads remain owner-scoped and private.

GET /api/v1/planner/availability returns the verified user's weekly availability. PUT replaces it atomically with a named IANA timeZone and windows containing dayOfWeek (Sunday 0), startHour, and endHour. Hours are half-open, with 24 allowed for midnight. An empty list clears scheduling restrictions. Reads and successful updates return a monotonic revision. Send the last observed revision as expectedRevision with updates to prevent overwriting a newer save. The planner always sends it. A stale revision returns 409 with stale_availability. Existing clients may omit expectedRevision. Itinerary drafting and approval check that each event fits within an available window.

GET /api/v1/activities lists private custom catalog entries for the verified account. It supports q for title and description, category, and after pagination. POST creates a private item with operationId, title, category, optional description, and a nonnegative USD costMinor decimal string. Optional venue coordinates use numeric lat and lng fields, supplied together, with latitude from −90 to 90 and longitude from −180 to 180. Both fields are null when no venue is saved. Identical retries return the same item. Changing the payload for the same operationId returns 409. Public event discovery never reads these private records.

POST /api/v1/planner/slots optionally accepts customActivityId. The server verifies that the private catalog activity belongs to the slot owner and uses the stored title. The slot stores the durable reference. An unknown or foreign activity returns 404. A linked activity with venue coordinates participates in the local straight-line travel checks, which can reject an insufficient gap with HTTP 409 and code slot_travel_conflict.

For an unlinked manual slot, POST can also accept numeric lat and lng together, with the same coordinate bounds as private activities. Coordinates are private to the owner and participate in travel checks. A replay must match the original coordinate pair. Schedule edits retain that pair.

GET and PUT /api/v1/planner/preferences support the account's travelMode setting. Reads and successful writes return a monotonic revision. PUT accepts standard, walk, or bicycle alongside interests and vibes; send the last observed revision as expectedRevision to prevent overwriting a newer save. A stale revision returns 409 with stale_preferences. Existing clients may omit expectedRevision. Omitting travelMode preserves the saved mode and new accounts use standard. Slot mutations and itinerary approval use the current saved mode for local straight-line estimates. A preference change leaves existing slots in place.

GET /api/v1/planner/slots/{id}/completion reads completion and the private reflection for the verified owner. PUT records completion after the slot has started and replaces the optional reflection (null clears it). Later edits preserve the first completion timestamp. Planner lists include completedAt and omit reflection text. Completed slots cannot be cancelled.

Completion reads and writes accept the `X-Escapade-Subject` header. A mismatch with the authenticated session returns 403. PUT with `{"completeOnly":true}` returns the original completion timestamp on replay and preserves the reflection. The reflection editor sends `previousReflection` with its update. If the saved text changed and differs from the requested text, the server returns 409. Responses containing reflection text use private, no-store caching.

An open reflection editor can queue a save in memory until the connection returns. It sends `X-Escapade-Planner-Replay: 1`, the verified subject, the observed `X-Escapade-Slot-Revision`, and `previousReflection`. When device enforcement is enabled, replay requires a valid enrolled device. An outdated slot or previous reflection returns 409 and the draft stays in the open editor. Closing, reloading, or changing accounts discards the in-memory draft.

GET /api/v1/planner/progress reports owner-scoped scheduled and completed slot counts for the preceding 30 days. It does not return titles or reflections.

A goal created with unit check-ins can opt into syncedCompletion. Its displayed progress counts that owner's synced completions since creation through its stored UTC deadline when set. The progress and completed state are computed on read; manual progress changes are unavailable for these goals.

Offline planner creation can send expectedSubject alongside the normal slot payload. When present, it must match the verified session subject. A mismatch returns 403 before application ownership resolution or mutation.
GET /api/v1/ai/memory returns the signed-in owner's planner memory consent and active interests. PUT accepts an explicit boolean `allowed`. Revocation deletes all owner interests in the same transaction. POST accepts one `interest` with consent, and an identical active interest returns the existing record. GET, PUT, and POST request bodies are capped at 4 KiB. DELETE /api/v1/ai/memory/{id} deletes an owned interest. These endpoints optionally bind the UI's expected Auth subject through `X-Escapade-Subject`. Every response, including errors and the empty DELETE response, is private and non-cacheable.
GET /api/events includes each listing's `sourceStatus`, with `recent` for a source check within 24 hours, `stale` for an older check, and `unknown` when there is no valid check timestamp. It returns the UTC `checkedAt` when known. Each listing includes `cost` and optional `costMax` as exact major-unit decimal strings, plus `costMinor` and optional `costMaxMinor` as integer strings in the listing currency. Source URLs and images are limited to HTTPS URLs without embedded credentials. Existing rows retain unknown freshness until an eligible source refresh.

Nearby discovery accepts latitude from −90 to 90, longitude from −180 to 180, a positive radius up to 500 miles, a horizon of 1–90 whole days, and a limit of 1–100 results. Optional filters accept `maxCost` as exact decimal text at the selected currency's minor-unit precision or `maxCostMinor` as a nonnegative integer string, `free=true` or `free=false`, and a category up to 100 characters after trimming. The two maximum-price parameters cannot be combined. A maximum-price filter compares integer minor units in SQL and admits free listings. `priceCurrency` selects a supported three-letter currency; when omitted, USD is used. Invalid filters return HTTP 400. To resolve saved listings, pass up to 100 repeated `id` parameters. This returns only matching active upcoming listings without a geographic or upper date bound. Both query modes return private, uncached successful responses.
The synced budget UI supports currency codes recognized by the runtime. Budget limits, planner commitments, and expenses use the selected period's currency and its minor-unit precision. The ledger API still accepts and returns integer strings. The UI displays existing unrecognized codes in raw minor units. Budgets remain separate by currency. The deterministic itinerary approval path still supports USD only.
GET /api/goals?view=dashboard returns the account's three most recently created goals with their derived progress and status. The private response requires a matching X-Escapade-Subject and omits descriptions and owner identifiers.

GET /api/v1/budgets/active returns up to five of the verified account's budgets active at the server time, ordered by end date. It requires a matching X-Escapade-Subject header and returns private, uncached summaries with exact minor-unit strings. The response includes hasMore when additional active budgets exist.

POST /api/v1/budgets/{id}/expenses also accepts a direct expense with `operationId` (UUID), `amountMinor` (positive integer string), `occurredAt` (UTC within the budget), and optional `description` and `category` fields. Category labels are trimmed, case-sensitive, and limited to 60 characters. A direct expense does not settle a commitment. Repeating the same normalized creation payload returns the current expense, and changing it under the same key returns 409. Expense history and exports include the category. Existing expenses and commitment settlements without a category are uncategorized.

Budget expense history accepts an optional category query parameter for an exact, case-sensitive category match. An explicitly empty category selects uncategorized expenses. Pass category with the nextCursor when paging a filtered history. The cursor must belong to that category and the same budget.

PATCH /api/v1/budgets/{id}/expenses/{expenseId}/category changes the category for an owned direct or settled expense. Send the last observed `categoryRevision` from history as `expectedRevision`, plus a category string. A blank category clears the label. HTTP 204 confirms the update or an exact matching retry, while a stale conflicting revision returns 409. Ledger amounts and commitment links remain intact.
GET /api/v1/budgets/{id}/expenses lists up to 25 expenses in the verified owner's budget, sorted by occurrence time and ID, newest first. Pass `nextCursor` as `after` for the next page. Cursors from another budget are rejected. Responses are private and include amount in exact minor units, occurrence time, description, and any linked commitment.
GET /api/v1/budgets/{id}/export downloads a private, versioned JSON snapshot of one owned budget. Amounts are decimal strings in the budget's minor units. The attachment includes the period, expenses and commitments, including cancellation timestamps and expense-to-commitment links. It excludes account identifiers, operation IDs, and planner references. Budgets exceeding 5,000 expenses or 5,000 commitments return 422 without a partial file.
PATCH /api/v1/planner/slots/{id} revises an owned, open slot. Send the last observed `expectedRevision`, a new edit `operationId`, title, UTC timestamps, and time zone. A successful edit advances the revision. An exact retry of the latest edit returns that revision. Stale edits, overlaps, incompatible budget periods, and linked activity title changes return 409. Device checks apply to requests marked as queued replay when enforcement is enabled.

## Readiness probe

GET /api/health is public and uncached. It returns HTTP 200 with status healthy when the app can query its configured database, or HTTP 503 with status unhealthy when the query fails. The payload contains only status. This probe covers application-to-database readiness.

## Private reflection export

GET /api/v1/planner/reflections/export takes the planner from and to timestamps for a range of up to 31 days. It requires an authenticated session and a matching X-Escapade-Subject header. The private, uncached JSON attachment contains only the owner's completed activities with saved reflections, selected by overlap with the requested window. The response includes version and reflections. Each reflection contains title, startsAt, endsAt, timeZone, completedAt and reflection. Empty results return an empty array, and an export exceeding 1,000 records returns HTTP 422. The separate calendar download excludes reflections.

## Synced personal data export

GET /api/v1/account/export requires an authenticated session and matching X-Escapade-Subject header. It returns a private, uncached version 1 JSON attachment with the owner's profile, planner preferences and availability, activities, schedule and reflections, goals, exact budget ledger, planner memory and saved event references. The privacy section includes device metadata, PS AIA grants and access times, and deletion request dates. The legacy section includes owned weekends, their planned activities where both source records belong to the account, and budget history in its original representation. Money in minor units is encoded as decimal strings. Every returned database collection is included without a per-collection record cap in a single repeatable-read snapshot. Credentials and operational records outside the listed sections, and browser-only records, remain outside this export.

The personal archive's groups section includes groups the account owns, its own membership history, itinerary items it published that are still readable, and its own readable expense shares. It omits invitation credentials, other members' records, and other participants' shares. Publication and share access is evaluated against eligibility and membership at the archive snapshot.

The personal archive includes the catalog reference for linked schedule slots and the account’s own internal reservation history. Reservation records include lifecycle dates and exact quote totals as decimal strings. Owner, replay, and eligibility fields are omitted. An account can export its own history after reservation eligibility is withdrawn.

Retained itinerary drafts appear in the archive with their owned budget reference, expiry, and validated catalog items. Approval identifiers are excluded.

All database-backed sections, including the groups section above, are read in the same repeatable-read transaction and returned in one attachment. The export does not split collections across requests, so edits and eligibility changes cannot produce a mixed-snapshot archive.

## Browser data download

Download data stored in this browser exports all browser-held records for the active verified account, including current activities, archived week records and their saved activity details, expenses, journal entries, and pending planner operations. Matching legacy records are included when their stored email matches the account’s verified email. Pending operations are read in one IndexedDB snapshot. If the active session, local account object, or legacy record map changes while queued operations are read, the export is abandoned and the user can retry. The browser-local archive and synced personal data archive are separate downloads; neither truncates collections at 1,000 records.

## Account deletion request

GET, POST and DELETE /api/v1/account/deletion-request require a verified session and matching X-Escapade-Subject header. GET returns the owner's pending request or null. POST requires a UUID id and confirmed set to true. An identical pending request returns HTTP 200 after the first HTTP 201. A different ID while a request is pending, or replay of a cancelled ID, returns HTTP 409. DELETE accepts the request id and returns HTTP 204 for an owned request, including an already cancelled one. Responses are private and uncached.

The workflow records and cancels requests. Fulfillment requires the account and identity deletion procedure, associated records and backup policy, and operational review before activation.

## Operator event ingestion

POST /api/events/ingest requires the operator bearer token and accepts an optional JSON object. Supported overrides are lat and lng within geographic bounds, city up to 120 characters, radiusMiles from 1 to 100, and daysAhead from 1 to 90. Radius and horizon are whole numbers. Omitting the body uses the configured defaults in code. Malformed or out-of-range input returns HTTP 400 before provider calls. GET is unsupported. Provider activation remains a separate release decision.

Ingestion is disabled by default. Following provider approval, a deployment may set the server-only `ESCAPADE_EVENT_INGESTION_SOURCES` to `eventbrite`, `ticketmaster`, or both separated by a comma, and supply the corresponding server-only credentials. An empty, unknown, or incompletely credentialed selection returns HTTP 503 before any provider is called.

## Availability sharing grants

GET /api/v1/account/availability-grants lists the signed-in account's grants in pages of 25. Use the returned `next` cursor as the `after` parameter. GET with an `id` returns the consumer and up to 25 access timestamps, newest first. If the access response includes `next`, pass it as `accessAfter` with the same grant ID to continue. A cursor outside that grant or removed by retention returns HTTP 404. DELETE with an `id` revokes an owned grant. A retry returns 204 and preserves the original revocation time. Grant consent bodies are limited to 4 KiB. Requests require a verified session and a matching X-Escapade-Subject. Responses are private and uncached. A revoked grant remains visible with its access history.

GET with options=1 lists the consumer identifiers configured by the operator in the server-only ESCAPADE_AVAILABILITY_CONSUMERS allowlist. POST requires a configured consumerId, confirmed set to true, and canonical UTC from, to, and expiresAt timestamps. The availability window and grant lifetime are each limited to seven days. A matching active retry returns the existing grant. Replays of revoked grants are rejected. Grant issuance defaults off and does not activate external consumer access.

## PS AIA consumer availability transport

POST /api/v1/integrations/availability defaults off. The server-only setting ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED enables the route. A consumer must be allowlisted and present its identifier in X-Escapade-Consumer and its own 32-byte random base64url bearer credential in Authorization. ESCAPADE_AVAILABILITY_CONSUMER_HASHES maps consumer identifiers to unique lowercase SHA-256 digests of their bearer strings. The server stores only digests.

Send grantId, from, and to. Dates use canonical UTC with milliseconds. The grant determines the account and constrains the window, expiry and revocation. The response contains version and busy intervals only. Missing, foreign, expired and revoked grants return the same unavailable response. Successful reads record access before returning. Verify TLS, credential distribution and rotation, rate limits and the approved use case before enabling the route on a deployment.

Each authenticated consumer receives up to 30 requests per database-clock minute, shared across app instances and grants. Authenticated malformed and denied requests count toward this quota. A consumer over quota receives HTTP 429 and Retry-After: 60. The application quota covers authenticated requests. Any deployment-level abuse controls for unauthenticated traffic require separate verification.

### Private planning groups

`GET /api/v1/planning-groups` lists the caller's eligible private groups and invitations, with an optional `after` cursor. The list also reports whether the caller can create a group. `POST /api/v1/planning-groups` accepts `operationId` and `name` to create or replay a group owned by the caller. Both require verified authentication and a matching `X-Escapade-Subject` header, and return private, uncached responses. The runtime flag `ESCAPADE_PRIVATE_GROUPS_ENABLED` is off by default. Eligibility is assigned outside this API.

`POST /api/v1/planning-groups/reports` accepts a groupId and a category of HARASSMENT, UNSAFE_ACTIVITY, PRIVACY, SPAM, or OTHER. Only eligible owners and active members can submit. Identical category submissions for the same reporter and group return 204 and retain a single record. Reports are private to the submission and operator workflows, and a reporter can see their own reports in their account archive. Both the runtime reporting flag `ESCAPADE_GROUP_REPORTS_ENABLED` and the matching public UI flag default off.

`GET /api/v1/operations/group-reports` lists up to 25 unreviewed reports per page. Use the nextCursor as the after parameter. Results include the report ID, group ID if the group still exists, category, and creation time. `PATCH` accepts a report ID as id and confirmed set to true. It records the first reviewer's verified subject and timestamp. The same reviewer can retry and receive 204. Another reviewer's retry returns 409. Acknowledgment records review without applying enforcement. Both methods require a verified session, a matching X-Escapade-Subject header, the default-off ESCAPADE_GROUP_REPORT_REVIEW_ENABLED flag, and a subject in the server-only ESCAPADE_GROUP_REPORT_REVIEW_SUBJECTS allowlist.

The default queue excludes escalated reports. Use queue=escalated to list unresolved escalations. With PATCH, action=escalate moves a pending report to that queue and stores the verified operator and timestamp. Action=resolve_escalation closes an escalated report and preserves the earlier escalation record alongside the resolution. A transition against a stale state returns 409. Unresolved escalations remain outside reviewed-report retention.

Operators can use action=suspend_group with groupId, the ID of an unresolved escalated report from that group, a UUID operationId, and confirmed=true. Query queue=suspended for a paginated list of paused group IDs and suspension timestamps. Use action=resume_group with groupId, the listed timestamp as expectedSuspendedAt, a fresh operationId and confirmed=true. An outdated timestamp returns 409. Repeat the same request and operation ID after an uncertain response. Replays preserve the current group state and do not undo later actions. While suspended, the group summary shows suspended=true. Shared itinerary and expense reads and writes, new invitations, and invitation acceptance are blocked. Existing memberships, publications, and allocations are preserved unless withdrawn or revoked. Reporting, departure, revocation, and owned withdrawals remain available.

`PATCH /api/v1/planning-groups` accepts the caller's pending invitation using `groupId` and `invitationId`. `DELETE /api/v1/planning-groups` withdraws the caller from a group using `groupId` and `confirmed: true`. Departure remains available after member eligibility is withdrawn. Both return `204` on success and use the same feature gate and session checks as listing.

`PUT /api/v1/planning-groups` lets the owner invite an eligible account identified by its exact Auth subject, using `groupId`, `memberSubject`, and `role` of `VIEWER` or `EDITOR`. The response is `204` and the invitation credential is available only in the invitee's listing. An owner can revoke a member or pending invitation with `DELETE` and `groupId`, `memberSubject`, and `confirmed: true`. These operations provide no directory lookup or invitation delivery.

`GET /api/v1/planning-groups/itinerary` accepts `groupId`, `from`, and `to` and returns shared titles, times, time zones, and opaque publication IDs to active eligible members and owners. Each row reports whether the caller may retract it. Use a range of at most 31 days. Ranges with over 1,000 shared items must be narrowed. `POST` publishes an owned slot with `groupId`, `slotId`, and `confirmed: true`. `DELETE` retracts a publication with `groupId`, `itemId`, and `confirmed: true`. The original slot stays intact. All three methods use the private group feature gate and verified session checks.

Private group messages require `ESCAPADE_PRIVATE_GROUPS_ENABLED` and `ESCAPADE_GROUP_MESSAGES_ENABLED`. The planner controls also require `NEXT_PUBLIC_ESCAPADE_GROUP_MESSAGES_ENABLED` at build time. GET /api/v1/planning-groups/messages with groupId reads up to 25 eligible messages newest first. Pass nextCursor as before with the same groupId for older messages. Active eligible viewers can read, and eligible owners and editors can send. The response includes mine and omits account and operation identifiers.

POST accepts groupId, body, a UUID operationId, and confirmed=true. Messages contain up to 1,000 UTF-16 code units of plain text. Identical retries return the same message. DELETE accepts groupId, id, and confirmed=true and allows the author to erase the body, even while group sharing is paused. Retrying the original send after withdrawal returns 409. Pausing sharing blocks reads and new sends. Departure and membership revocation also erase the member’s message bodies in that group. The account archive includes only the owner's unwithdrawn authored messages.

`POST /api/v1/planning-groups/expenses` allocates an owned expense equally among explicitly selected eligible group participants. Supply `groupId`, `expenseId`, `operationId`, `participantSubjects` including the caller, and `confirmed: true`. Creation returns `201` and exact replay returns `200`, both with an `allocationId`. A recorded operation ID cannot recreate a withdrawn allocation. Use a new operation ID for deliberate reallocation. `GET` with `groupId` and `allocationId` returns only the caller's exact minor-unit share and currency. These operations use the private group feature gate and do not move money.

Omit `allocationId` on the group expense `GET` request to list the caller's shares in that group. The response includes up to 50 shares and `nextCursor` for the optional `after` parameter. Each item adds a canWithdraw flag for the source expense owner to the minimized single-share response.

`DELETE /api/v1/planning-groups/expenses` withdraws a group expense allocation. Supply `groupId`, `allocationId`, and `confirmed: true`. Only the verified owner of the source expense can withdraw it, including after loss of group eligibility. A successful response is `204`. Withdrawal removes the group shares without changing the source expense.

### Internal reservations

`/api/v1/reservations` is off unless `ESCAPADE_RESERVATIONS_ENABLED=true`. All requests require a verified session and matching `X-Escapade-Subject`. With an eligible account and active synthetic inventory, `POST` creates a hold using `inventoryId`, `operationId`, and `quantity`. `PUT` accepts the quoted currency and exact decimal-string total using `inventoryId`, `holdId`, `quote`, and `confirmed: true`. `DELETE` requires the IDs, `confirmed: true`, and an `action` of `release` or `cancel`. This API changes internal inventory only. Payments, merchant activation, and public availability remain separately gated.

`GET /api/v1/reservations` returns the caller's holds and reservations, including exact quotes and lifecycle status. It returns up to 50 rows with an optional `after` cursor and a `canHold` flag for current eligibility. Verified owners can still read their history after reservation eligibility changes. The response omits account and operation identifiers.

An unexpired, unconfirmed hold on inactive inventory is listed as paused. New holds are unavailable while inventory is paused. Replaying the existing hold request or attempting confirmation returns 409. The owner can release it, or confirm against the original quote if inventory becomes active again before expiry. Existing confirmed reservations retain their status and cancellation remains available.

Internal inventory operators can read a record by id with GET /api/v1/operations/inventory. PATCH accepts inventoryId, a UUID operationId, active, expectedRevision, and confirmed=true. It changes availability and records the operator and prior revision. A stale revision returns 409. Retrying a saved operation with matching inputs returns 204 without applying it again. Access requires the default-off ESCAPADE_INVENTORY_OPERATIONS_ENABLED flag, a verified session with matching X-Escapade-Subject, and a subject in the server-only ESCAPADE_INVENTORY_OPERATOR_SUBJECTS allowlist.

POST on the same endpoint creates inactive inventory. Send capacity, a supported currency code, a nonnegative unitPriceMinor decimal string, a UUID operationId, and confirmed=true. A successful create returns 201 with the inventory code and revision. An identical retry by the same operator returns 200 with the existing inventory. Changing the quote or capacity for the same operation returns 409. Enabling inventory requires a separate state change.

GET /api/v1/merchant/application returns the verified caller's application or null. POST accepts businessName and confirmed=true, and stores one application per account. An identical retry returns the existing record. Changing the name after submission returns 409. Applicants can also read their application through the account archive.

GET /api/v1/operations/merchant-applications lists pending applications by ID, excluding the reviewer's own application. PATCH accepts id, status set to APPROVED or DECLINED, and confirmed=true. The first decision records the reviewer and time. The same reviewer can replay that decision. Both surfaces require a matching verified session and the default-off ESCAPADE_MERCHANT_ONBOARDING_ENABLED flag. Review additionally requires ESCAPADE_MERCHANT_REVIEW_ENABLED and an approved subject in ESCAPADE_MERCHANT_REVIEW_SUBJECTS. Approval records a review decision only.

GET /api/v1/merchant/listing-drafts lists up to 25 drafts owned by the caller, including an optional after cursor. POST accepts title, description, and a UUID operationId and requires an approved application. Identical creation retries return 200 with the current draft after the initial 201. PATCH accepts id, title, description, expectedRevision, and a UUID operationId. A successful edit increments revision. An exact replay of the most recent edit returns 200 and a stale revision returns 409. PATCH also accepts action=submit, id, expectedRevision, and confirmed=true to mark the current revision for internal review. Submitting the same revision again returns 200. Editing or withdrawing clears the submission. This action does not expose the draft in discovery. DELETE accepts id and confirmed=true, redacts the draft text, and retains the operation ID to prevent a delayed creation retry from restoring it. Drafts appear only in the owner's listing response and account archive. Both ESCAPADE_MERCHANT_ONBOARDING_ENABLED and ESCAPADE_MERCHANT_DRAFTS_ENABLED must be enabled.

### Private merchant listing review

GET /api/v1/operations/merchant-listing-reviews lists up to 25 undecided submissions with an optional after cursor. PATCH accepts id, revision, decision (APPROVED or DECLINED), and confirmed=true. The route requires the merchant reviewer scope and excludes the caller's own drafts. Decisions apply only to the submitted revision. An exact retry by the same reviewer returns 204. A stale or conflicting decision returns 409. The merchant can read the decision with their draft. Editing or withdrawing clears the decision, and approval grants no publication or inventory access.

### Merchant listing publication for a controlled cohort

When merchant listings are enabled, the owner can PATCH the draft with action=publication, id, revision, version (the current publicationVersion), published (a boolean), and confirmed=true. Publication requires approval of the current revision. A successful toggle increments publicationVersion. An exact retry of the last toggle returns the saved state. Editing or withdrawing removes the listing from the cohort view.

GET /api/v1/merchant/listings requires the server-side listing reader cohort and a verified session with a matching X-Escapade-Subject. It returns at most 25 published listings with only id, title, description and an optional approved referral URL and supports an after cursor. ESCAPADE_MERCHANT_LISTINGS_ENABLED and ESCAPADE_MERCHANT_LISTING_READER_SUBJECTS control the feature and its audience.

### Merchant referrals

Draft creation and editing accept an optional referralUrl. The URL must use HTTPS, match an exact origin in ESCAPADE_MERCHANT_REFERRAL_ORIGINS, and omit credentials, query parameters and fragments. The URL is part of the reviewed revision. Withdrawal erases it and edits invalidate review and publication. The catalog suppresses links whose origins are removed from the allowlist. Links use noreferrer. Escapade makes no server request to the destination and records no click or commission.
