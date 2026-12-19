# Escapade Phase 4 — Codex-native starter kit v2.0
Standalone review package; not installed. Product Baseline v1.0 (30 decisions) and Architecture v1.0 (25 ADRs) remain approved and unchanged. Implementation plan NOT approved. No app edits, database changes, repository writes, spending, deployments or skill installs authorized by this kit.

## Start here
1. Extract outside the existing app, e.g. A:/Projects/Escapade-Codex-Starter-Kit-v2.0. Never overwrite the repository.
2. Read docs/SETUP_WINDOWS.md. Use Codex with your existing ChatGPT Plus login. Optional CLI installation is a user decision; no Cursor purchase needed.
3. Run read-only preflight if desired. Open local app folder in Codex with read-only permissions and no escalation, MCP, external tools or hooks. Supply kit docs separately; paste MASTER_PROMPT.md. No files need to be copied into the repository for G0.
4. Review evidence and the exact local M0/M1 plan. Stop for explicit owner approval.
5. Only after approval, selectively merge overlay and docs, resolve config conflicts, review pinned skill revisions/licenses, establish tests. CI/MCP examples inactive; no automatic commits or deployments.

## Contents
- docs/: portable approved-direction summaries, complete decision registers, logical schema, API, AI, security, roadmap, tests and provisional implementation plan.
- overlay/: AGENTS.md, .codex/agents (12 role definitions), .codex/config.toml (read-only proposed), .agents/skills (six original workflow skills), PR template and inactive CI example.
- templates/: optional workspace-write and disabled MCP TOML examples, third-party skill inventory, approval record.
- scripts/: read-only PowerShell preflight.
- MASTER_PROMPT.md: first run read-only audit and plan.
- VALIDATION.md and CONVERSION_NOTES.md: scope and verification details.

No third-party skill code bundled. No paid tools configured. Exact revisions/licenses and client compatibility require local review. Model selection inherits the active Codex session; do not use API keys or paid speed modes, extra credits or resets. Plus usage is limited and may be shared with other agentic features. Application AI requires its own authorized runtime. This is not executable DB migrations or a complete OpenAPI contract. Use the original approved conversation as authority for finer requirements; report conflicts instead of inventing details.
