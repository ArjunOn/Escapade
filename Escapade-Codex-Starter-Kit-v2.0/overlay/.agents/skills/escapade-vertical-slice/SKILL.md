---
name: escapade-vertical-slice
description: Plan, implement and verify one Escapade vertical slice with explicit human approval gates.
---
# Workflow
Read AGENTS.md and relevant requirement/ADR. Inspect current code and state; before approval only read-only commands. Draft plan with file paths, acceptance cases, test commands, rollback and blockers; stop. Once exact approval received, write failing test, make minimal fix, run tests, review independent of author, address verified defects, rerun. Report actual outputs, unrun tests and risks. Keep user data private; no unauthorized provider calls or migrations. Never equate a mock with live feature. No commits, push, merge or deploy without separate approval.
