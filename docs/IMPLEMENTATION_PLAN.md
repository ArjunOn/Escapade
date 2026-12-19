# Authorized implementation plan

Execute dependency-ready slices under the owner's M0-M10 authorization. See DEVELOPMENT_PROGRESS.md for verified status.

| ID | Scope | Acceptance evidence |
|---|---|---|
| M0.01 | Inspect repo/branches/worktree | Actual commit and owner-authorized isolated branch; no lost work |
| M0.02 | Inspect tool/dependency versions | Compatible Node/npm, lockfile, scripts, security risk list |
| M0.03 | Review and install selected skills | Pinned sources, licenses, discovery confirmed |
| M0.04 | Reconcile approved docs and rules | Preserve product approval history; current owner authorization and scope visible |
| M0.05 | Configure roles/workflows | Least privilege, no auto-run, role fallback documented |
| M0.06 | Baseline checks | Actual exit codes and preexisting failures recorded |
| M0.07 | Local isolated DB | Confirm target, synthetic data, restore procedure |
| M0.08 | Consolidate auth | Identity mapping, no legacy password persistence, safe migration |
| M0.09 | Authorization foundation | Cross-user denial and scoped protected-profile tests |
| M0.10 | Modular boundaries | Domain tests independent of UI/DB; minimal refactor |
| M0.11 | CI/test setup | Required scripts, test DB, pinned actions, passing checks |
| M0.12 | Foundation review | Evidence, risk review, M1 go/no-go |
| M1.01 | Onboarding | Sign-in, guest mode, optional consent, persistence |
| M1.02 | Preferences/availability | Edit, persist, timezone and default privacy |
| M1.03 | Catalog/custom activities | Search, filter, private custom entries |
| M1.04 | Schedule | CRUD, valid intervals, conflicts and concurrent writes |
| M1.05 | Budget/expenses | Exact money, currency, commitments/settlement |
| M1.06 | Recommendations | Hard filters first, deterministic ranking |
| M1.07 | Itinerary generator | Feasible draft, optional local AI, no unapproved cloud |
| M1.08 | Validation | Recheck on save; reject or explicit resolution of conflicts |
| M1.09 | Goals | Link activities to user goals, accurate progress |
| M1.10 | Completion/reflection | Persist completion, expenses, private journal |
| M1.11 | Dashboard | Accessible responsive navigation, actual derived metrics |
| M1.12 | Integrated verification | Full journey, two-user isolation, edge cases, build |

## Execution boundaries

Keep development isolated and within zero additional budget. Record each slice and verification evidence. Production data, protected branch pushes, paid services and deployment require separate authorization.

## First vertical slice detail
Use synthetic users A/B and curated activities. A onboards, chooses interests, timezone and budget, creates/searches activity, generates feasible itinerary with deterministic planner, edits and approves, records expense and completion, updates goal, writes reflection, logs out and signs back in. B cannot read/edit A's private records even with guessed IDs. UI renders real persisted values; no fake success. Initial local/mock provider explicitly labeled; no fake live event/reservation. Verify DST, zero time/budget, duplicate submit, stale version, invalid amount/currency and keyboard access. Reuse existing app components where safe. Implementation design before exact path selection, not a rewrite.
