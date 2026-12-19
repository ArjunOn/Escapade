> The owner has authorized autonomous M0–M10 development under AGENTS.md. Routine implementation tasks do not require per-slice approval. Separate authorization remains required for hosted or production systems, external spending, protected branch operations, and public deployment.

# Workflow operating model
Use primary Codex as orchestrator and sequential roles by default. A focused helper may be used when available and valuable; reviewers receive the diff, requirements and tests rather than author assertions. Avoid parallel edits to the same files. Use repository skills $plan-slice, $implement-slice, $review-slice, $debug-slice, and $verify-release, or read their SKILL.md files directly if skill discovery is unavailable. Always load AGENTS.md, relevant ADRs, the current task scope and applicable skills. Follow the current owner authorization and platform permissions.

| Workflow | Trigger | Steps | Gate |
|---|---|---|---|
| Feature | Next dependency-ready task in the authorized plan | Inspect -> acceptance criteria -> regression tests -> implement -> review -> evidence | Merge separately |
| Bug | Reproducible defect | Reproduce -> root cause -> bounded plan -> regression test -> fix -> verify -> evidence | Merge separately |
| Migration | Schema change | Inspect -> additive design -> backup/restore -> isolated development test -> reconcile | Shared, hosted, or production databases require separate authorization |
| Dependency/skill update | Reviewed need | Inspect exact revision, terms and scripts -> record pin -> test | No auto-update; stay within zero additional budget |
| CI | Manual workflow dispatch or authorized pull request | Read-only token, pinned actions, scripts, isolated tests, report | No deployment |
| Release | Owner requests | Verify funding, legal/provider/safety/readiness, tests, flags, restore | Separate explicit deploy |

No cron or autonomous background agents needed initially. GitHub Actions example deliberately inactive; configure actual test scripts and isolated DB before activation. No claims of deployed or scheduled automation.

## Subscription-efficient execution
Do not start paid CI agents or API jobs. Run conventional lint, tests and builds in isolated local worktrees and ordinary GitHub Actions only within free quotas. Use one primary Codex session per slice; use at most one focused helper at a time when valuable, with no nested delegation. Use standard speed for routine tasks and spend no additional credits. Stop when included usage is exhausted and leave a concise progress record with actual evidence and the next task.
