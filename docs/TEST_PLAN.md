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

## Local authenticated HTTP fixture

Run the disposable PostgreSQL verification script with `-WithHttp` to build and start the production app on loopback. The fixture uses the installed Supabase SSR client to create two synthetic sessions through a local Auth protocol stub. It exercises the real application HTTP routes and local PostgreSQL. It does not validate a real GoTrue deployment, JWT verification, Supabase configuration, or browser interactions. Port 37613 can be overridden with ESCAPADE_HTTP_FIXTURE_PORT.

Use `-WithBrowser` and set ESCAPADE_BROWSER_PATH to an installed Chromium executable to require the HTTP and headless browser checks. An unset or missing executable path fails before database setup. The fixture checks that the worker cache contains only the public offline response, navigates to the planner while the loopback application is stopped, and confirms online navigation resumes when the connection returns.

For workstation UI checks when headless Chromium cannot start, set `$env:ESCAPADE_MANUAL_BROWSER = 'true'` and run the same verifier with `-WithHttp`. After the local HTTP suite passes, the fixture starts the app on loopback and waits in the terminal. Open the printed local origin in the workstation browser and use only the synthetic account credentials printed by the fixture. Press Enter in the verifier terminal to stop the app and close the local Auth fixture. This opt-in hold mode is interactive and is not a replacement for automated browser assertions.

The optional Chrome fixture opens Planner under two synthetic authenticated accounts. It blocks planner mutations, checks IndexedDB, restores the connection, and verifies account isolation and replay of creation, cancellation, and completion. It also sends native Tab and Enter input to navigate weeks and submit a reflection after a simulated connection loss. The fixture checks that the draft stays in the open editor, is absent from the mutation queue, and is persisted by the application after reconnection.

The same fixture generates an itinerary from synthetic catalog records, excludes an activity, and checks the selected total. After an interrupted approval attempt it checks that the selection stays fixed, retries the save, and verifies the resulting slots and budget commitment through the owner API.

After approval, the browser records an expense against a commitment, checks the spent, committed and remaining balances, and reloads to check persistence. It verifies the owner's synced completion goal, then checks that a second account sees its own empty goal and budget balances.

The HTTP fixture verifies planner-memory ranking before consent, with a saved interest, and after revocation. It checks the second account's ranking independently. It also exercises the memory cleanup command in count and apply modes and checks that an active record survives.

Calendar export coverage includes iCalendar escaping and UTF-8 folding, owner-only HTTP download and private-field exclusion. Chromium uses its disposable profile directory as the download destination and verifies the resulting calendar file.

Calendar import coverage includes UTC and named time zones, rejection of ambiguous local times and malformed files, and skipping recurring or duplicate events. Chromium previews a file before any save, selects one of two events, and checks that importing it again returns the existing slot. The unselected event remains absent.

Weather verification checks the disabled default in a unit test. The Chromium fixture enables the interface only for its local build and intercepts the forecast call before it reaches the network. It checks that opening or reloading the planner makes no forecast request, confirms the user-triggered coarse coordinates and request privacy settings, then dismisses the synthetic forecast.

## Hosted verification

The Escapade verification workflow is configured for manual dispatch. It installs from the lockfile, runs lint, type checking and unit tests, and invokes the same disposable PostgreSQL, production HTTP and Chromium verifier on the Ubuntu runner. The first hosted run and any change to required checks remain separate release decisions.
