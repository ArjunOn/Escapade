# Proposed API contract inventory (not OpenAPI yet)
Version /api/v1, JSON, cursor pagination, verified authentication, policy checks, validated inputs and response schemas, stable errors (code/message/requestId), version/conditional mutation, idempotency for retryable operations. Monetary minor units encoded as decimal strings. Never trust owner IDs supplied by caller; resolve authorized profile from authenticated context.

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
