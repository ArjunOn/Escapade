# Test plan — proposed, not run
| Case | Expected |
|---|---|
| User A and B read/write by guessed IDs | Deny cross-user access, no leaked content |
| Guest onboarding | Minimal data, no required sensitive permissions |
| Login/relogin | Persistent authorized data, no stored plaintext credentials |
| Revoked device/session/consent | Subsequent access denied, memory retrieval excluded |
| Schedule start >= end | Reject |
| Overlapping blocking allocations incl concurrent save | Detect and prevent prohibited overlap |
| DST gap/fold, recurring activity | Correct explicit timezone resolution |
| Zero budget/time | No incompatible recommendations |
| Expense settlement | No double counting; exact minor units |
| Mixed currencies | Reject or explicit conversion snapshot |
| Duplicate mutation, webhook or offline replay | Idempotent, same result for same payload |
| Same idempotency key different payload | Conflict |
| Stale offline version | Detect, revalidate, no silent high-impact overwrite |
| Malicious provider description | No unauthorized tool action |
| AI draft with invalid constraints | Reject, do not save or charge |
| Protected user restricted action | Deny at backend |
| Concurrent inventory hold | Never exceed available capacity |
| Keyboard/screen reader/contrast | Accessible core experience, WCAG 2.2 AA target |
| Full M1 journey | Persisted and consistent from onboarding to reflection |

M0/M1 required: lint, type check, unit/domain, DB integration, authorization, E2E and production build once scripts exist. Review actual commands in package.json; no `--if-present` for required checks. Use disposable test DB, synthetic fixtures and no production secrets. Later marketplace/AI/social/offline cases are gates for those capabilities, not claims of current coverage. Capture command, exit code, commit, environment, relevant output and failures. Do not skip failing tests or claim pass based on code inspection. Verify restore before production.
