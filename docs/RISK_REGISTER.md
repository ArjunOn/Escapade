# Risk register
| Risk | Impact | Mitigation / gate |
|---|---|---|
| Branch divergence or dirty worktree | High | Prior changes are preserved in the original worktree and backed up. Reconcile divergence before integration. |
| Legacy credentials/client persistence | Critical | Active browser records use Auth subjects. Older email-keyed data is preserved separately after credential removal. Trusted recovery and deployed Auth verification remain open. |
| DB target unknown | Critical | Isolated migration and restore have passed with synthetic records. Verify the target and recovery procedure independently before any release database write. |
| Scope vs zero budget | Critical | Vertical slices, quotas, no paid activation without funds |
| External provider licensing/pricing | High | Review current terms, quotas, rights and eligibility |
| Child/social safety | Critical | Age-aware policy, moderation, regional readiness |
| Payment/booking duplication | Critical | Idempotency, signed webhooks, inventory locking |
| Offline conflict | High | Local Chromium verifies account-bound creation, cancellation, and completion replay. Broader mutation coverage and fresh offline private navigation remain open. |
| AI prompt injection or data leakage | Critical | Allowlist tools, purpose checks, no raw secrets |
| Skill/action supply chain | High | The manual CI workflow uses full upstream action SHAs. Hosted execution and broader skill and dependency reviews remain open. |
| Repository license change | High | Review prior rights; no automatic privatization |
| Unverified dependencies | High | Audit lockfile, versions and known vulnerabilities |
