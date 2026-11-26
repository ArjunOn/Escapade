> Development is authorized under AGENTS.md. Older G0/G1 instructions below describe the original starter-kit review. Follow DEVELOPMENT_PROGRESS.md for current status.

# Workflow operating model
Use primary Codex as orchestrator, sequential roles by default. Subagents when supported and context isolation matters; reviewer receives diff, requirements and tests, not author assertions. No parallel edits to same files; if worktrees approved, coordinate integration. Use repository skills $plan-slice, $implement-slice, $review-slice, $debug-slice, $verify-release, or read their SKILL.md instructions directly if skill discovery is unavailable. Always load AGENTS.md, relevant ADRs, exact ticket and skills. Approval gates G0–G4 defined in IMPLEMENTATION_PLAN.md.

| Workflow | Trigger | Steps | Gate |
|---|---|---|---|
| Feature | Owner selects ticket | Inspect -> plan -> approval -> test/implement -> review -> evidence | Merge separately |
| Bug | Reproducible defect | Reproduce -> root cause -> bounded plan -> approval -> regression test -> fix -> verify | Same gates |
| Migration | Schema change | Inspect -> additive design -> backup/restore -> approval -> isolated test -> reconcile | Separate DB approval |
| Dependency/skill update | Reviewed need | Inspect current revision/terms -> compare diff -> approve pin -> test | No auto-update |
| CI | Approved PR/workflow_dispatch | Read-only token, pinned actions, scripts, isolated tests, report | No deployment |
| Release | Owner requests | Verify funding, legal/provider/safety/readiness, tests, flags, restore | Separate explicit deploy |

No cron or autonomous background agents needed initially. GitHub Actions example deliberately inactive; configure actual test scripts and isolated DB before activation. No claims of deployed or scheduled automation.

## Subscription-efficient execution
Do not start paid CI agents or API jobs. Run conventional lint, tests and builds in local approved worktrees and ordinary GitHub Actions only within free quotas. Use one main Codex session per slice, one subagent only if independent review is valuable and explicitly approved. Use standard speed and modest reasoning for routine tasks; raise effort only for difficult auth/migration/security tasks. Stop before buying extra credits or resets; resume when included allowance is available. Keep a concise evidence record for the next session, after approval to write docs.
