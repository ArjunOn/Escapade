# Risk register
| Risk | Impact | Mitigation / gate |
|---|---|---|
| Branch divergence or dirty worktree | High | Establish authoritative commit and protect changes |
| Legacy credentials/client persistence | Critical | Audit and approved migration, session isolation tests |
| DB target unknown | Critical | Verify local disposable DB before writes, backup/restore |
| Scope vs zero budget | Critical | Vertical slices, quotas, no paid activation without funds |
| External provider licensing/pricing | High | Review current terms, quotas, rights and eligibility |
| Child/social safety | Critical | Age-aware policy, moderation, regional readiness |
| Payment/booking duplication | Critical | Idempotency, signed webhooks, inventory locking |
| Offline conflict | High | Version checks, scoped tombstones and revalidation |
| AI prompt injection or data leakage | Critical | Allowlist tools, purpose checks, no raw secrets |
| Skill/action supply chain | High | Review exact revisions, licenses and scripts |
| Repository license change | High | Review prior rights; no automatic privatization |
| Unverified dependencies | High | Audit lockfile, versions and known vulnerabilities |
