# Controlled release readiness

## Local candidate evidence

Use the isolated development worktree and synthetic fixtures. Record the candidate commit, command results, and scope of verification in [Development progress](DEVELOPMENT_PROGRESS.md).

```powershell
git status --short --branch
git rev-parse HEAD
npm run lint
npm run type-check
npm test
$env:ESCAPADE_BROWSER_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
./scripts/verify-local-database.ps1 -PostgresBin 'C:/Program Files/PostgreSQL/16/bin' -ScratchRoot '..' -WithBrowser
```

Use the installed Chromium and PostgreSQL paths for the current workstation. The final command covers migration replay, schema parity, backup and restore, the production build, two synthetic Auth sessions over HTTP, and headless Chromium. Check the final exit code and test output. The HTTP rehearsal checks readiness recovery on the same application process after both a missing database at startup and a runtime loss of database connectivity. The runtime rehearsal closes connections only to a disposable database created by the fixture. The local Auth fixture validates app behavior under synthetic sessions. Deployed identity, key rotation, and session controls require evidence from an authorized environment.

Production HTML is rendered per request to issue a fresh CSP nonce. Confirm that the release target preserves private, uncached document responses and account for dynamic rendering in the hosting capacity and budget review.

### Availability integration activation

For a separately approved consumer, assign one allowlisted identifier and provision one 32-byte random credential. Share the credential through an approved secret delivery channel and configure only its SHA-256 digest on the server. The account owner confirms the scope and provides the active grant ID shown in Availability sharing. Keep the transport disabled until TLS and request logging have been checked.

In an authorized test environment, verify that an enabled consumer can read only the approved busy intervals, that access appears in the owner's history, and that revocation blocks further reads. Rotate a credential by replacing its digest, verify the previous credential returns HTTP 401, and verify the new credential against a test grant. Disabling transport stops all consumer reads. Removing an identifier from the allowlist stops new grants and consumer authentication for that identifier.

The disposable loopback database supports a retention rehearsal with `node scripts/cleanup-availability-access.mjs --before <past-UTC-ISO-timestamp>`. Review the count first. Adding `--apply` deletes access records strictly before the cutoff and preserves grant and revocation records. The verifier exercises both modes with synthetic rows. Set the actual retention period and authorize the production target separately before scheduling cleanup.

## Gates for a controlled rollout

| Gate | Required evidence |
|---|---|
| Candidate and approvals | Exact reviewed commit and separately authorized target, database operation, deploy and cohort. Confirm the hosting and verification plan stays within the approved budget. |
| Authentication and database | Verify deployed Auth and account isolation with authorized test accounts. Confirm runtime and migration roles, application schema parity and appropriate access controls. Rehearse restore and record the result before applying changes to a release target. See [Database](DATABASE.md). |
| Optional features | Keep external ingestion, weather, AI providers, PS AIA transport, live marketplace and protected-user activation gated until the relevant security, privacy, consent, cost and operational evidence exists. Review build-time public flags as well as runtime configuration. |
| Operational ownership | Assign responsibility for readiness, support, access and security incidents, rollback, and recovery before inviting a cohort. Establish a review point before expansion. |

Keep group reporting off until the release owner approves the operator review process, response ownership, moderation retention, and the restricted database roles for report access. The local verifier checks that row-level security blocks a restricted role with direct table grants on both the migrated database and the restored copy. Application-level tests use the disposable database owner. Verify the deployed application and operator role permissions separately.

The private operator screen at `/operations/group-reports` shows pending and escalated queues. It requires confirmation before operators acknowledge, escalate, or resolve a report. Escalation is recorded in the queue for follow-up. Before enabling review, assign operator subjects through the server-only allowlist, rehearse removing an operator, and assign responsibility for following up on escalations and recording enforcement decisions. Review and intake have separate runtime flags so operators can continue processing an existing backlog if intake is paused.

To remove a reviewer, remove their subject from ESCAPADE_GROUP_REPORT_REVIEW_SUBJECTS and apply the runtime configuration to all serving instances. Recheck with an existing session for the removed account. The review API should return 404 for reads and decisions, and the private page should omit review content. A remaining reviewer should still see the backlog. Check the removed account's separately assigned scopes before deciding whether to remove those too. The authenticated HTTP verifier rehearses the change and restoration locally.


The operator screen supports pausing sharing from an unresolved escalation and resuming it from the Paused groups queue. Audit records retain the operator, operation ID, timestamp, and report reference for pauses. Before activation, establish the criteria for pausing and resuming and approve audit retention.

The private `/operations/inventory` screen lets approved operators look up an internal inventory code and confirm a pause or reopening. Use the inventory-specific allowlist and verify a group review operator cannot access this screen without that separate assignment. Before production activation, verify inventory operator removal and the release database permissions for the audit table.

The gated `/merchant/application` screen lets applicants submit and check status. The private `/operations/merchant-applications` screen lets authorized reviewers record a decision. Before enabling either screen for a cohort, approve merchant identity checks, reviewer responsibilities, and retention. A decision in this queue does not enable live listings or transactions.

Rehearse report retention against the disposable loopback database with `node scripts/cleanup-group-reports.mjs --before <past-UTC-ISO-timestamp>`. Review the count before adding `--apply`. The cutoff is based on review time. Reports reviewed exactly at the cutoff and pending reports are retained. A later submission can create a new report after its previous record has been purged. Production retention periods, incident preservation, and database access require separate review.

## Monitor and recover

Probe `GET /api/health` for HTTP 200 and the documented status payload. A 503 indicates the application could not query its configured database. Check authentication, core planner mutations, account isolation, and sync separately with authorized test accounts because the readiness probe checks database connectivity without contacting Auth. Record the candidate version, time, symptom and outcome. Keep user details, credentials, and raw provider payloads out of shared evidence.

Suspend cohort expansion on a sustained readiness failure, broken authentication, unexpected external cost, or a confirmed privacy or data-integrity issue. Disable an affected optional feature where supported and restrict access during triage. Return to the last verified application version only after checking compatibility with the current schema and queued operations. For suspected data loss or corruption, preserve approved evidence and validate a backup in isolation before any separately authorized restore or forward repair. Before resuming, repeat readiness, authentication, and the affected journey and document the outcome.

### Pause and resume the merchant catalog

Set ESCAPADE_MERCHANT_LISTINGS_ENABLED=false in the approved target's runtime configuration and roll it out to all serving instances. Verify readiness, then use an authorized cohort account to check the catalog API returns 404 and the catalog page omits listing content. The owner can still read private drafts and withdraw them. This switch preserves publication state, so previously published listings become visible again when reopened. Review and withdraw affected listings before restoring the cohort.

For a referral-only incident, remove the affected origin from ESCAPADE_MERCHANT_REFERRAL_ORIGINS and roll out the revised configuration. Verify the catalog continues to display the listing without its link, both in the API and in the page. Review the destination before restoring its origin.

The authenticated HTTP verifier rehearses these changes against one disposable PostgreSQL database using a synthetic published listing. The hosted rollout and operator response remain separate release gates.

### Hosted password recovery gate

Configure the exact approved application origin followed by `/reset-password` as an Auth redirect before testing hosted recovery. Use a synthetic staging account and confirm email delivery, successful password update, and sign-in with the new password. Request and open the reset link in the same browser profile so the PKCE verifier is available. Recovery session tokens are kept in page memory and do not sign the user into the planner.
