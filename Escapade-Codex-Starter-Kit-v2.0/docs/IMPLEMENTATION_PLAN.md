# Proposed implementation plan — approval required
Plan is provisional until read-only local audit supplies branch/commit, actual paths, current scripts, migrations and data risks. No application edits yet. Each row becomes a bounded ticket with exact files, tests, rollback, dependencies, and owner approval; stop if assumptions fail. All statuses NOT STARTED.

| ID | Scope | Acceptance evidence |
|---|---|---|
| M0.01 | Inspect repo/branches/worktree | Actual commit and owner-approved branch; no lost work |
| M0.02 | Inspect tool/dependency versions | Compatible Node/npm, lockfile, scripts, security risk list |
| M0.03 | Review and install selected skills | Pinned sources, licenses, discovery confirmed |
| M0.04 | Merge approved docs and rules | No overwrite, approval records and scope visible |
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

## Dependency and approval gates
G0 now: read-only audit, no network fetch without approval, no writes/installs/builds. G1: user approves revised implementation plan and exact branch; setup and M0 only within scope. G2: M0 evidence accepted, M1 slice plans approved. G3: each slice review and explicit merge approval. G4: separate deployment, external integration, data migration and spending approvals. Stop on dirty/unknown branch, credential exposure, unexpected destructive migration, failing critical test, new cost, privacy/age/payment concern or requirements conflict. Do not claim completion or auto-merge. Rollback: revert only approved branch changes, preserve preexisting changes, database recovery per migration-specific plan; never reset production.

## First vertical slice detail
Use synthetic users A/B and curated activities. A onboards, chooses interests, timezone and budget, creates/searches activity, generates feasible itinerary with deterministic planner, edits and approves, records expense and completion, updates goal, writes reflection, logs out and signs back in. B cannot read/edit A's private records even with guessed IDs. UI renders real persisted values; no fake success. Initial local/mock provider explicitly labeled; no fake live event/reservation. Verify DST, zero time/budget, duplicate submit, stale version, invalid amount/currency and keyboard access. Reuse existing app components where safe. Implementation design before exact path selection, not a rewrite.
