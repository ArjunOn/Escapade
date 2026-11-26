> Development is authorized under AGENTS.md. Older G0/G1 instructions below describe the original starter-kit review. Follow DEVELOPMENT_PROGRESS.md for current status.

# Windows setup — Codex + ChatGPT Plus (v2.0)

## 1. Before you begin
Existing application: `A:/Projects/Escapade`. Extract this kit as a separate sibling folder, e.g. `A:/Projects/Escapade-Codex-Starter-Kit-v2.0`. Never extract over the app. Product and architecture approved; implementation NOT approved. No Cursor subscription or additional paid tooling required. Codex uses your included ChatGPT allowance, which may be shared with other agentic features; stop when exhausted, do not buy credits or resets. Plus is not the Escapade consumer AI backend.

## 2. Choose one Codex interface
Recommended: desktop app from https://chatgpt.com/download, sign in with the existing Plus account, select Codex and a local project folder. Alternatively use VS Code with the official Codex extension or the CLI (more explicit permission controls). Check the installed client's permission settings, available models and usage. Do not enable Full Access, fast/ultrafast paid options, API billing or automatic approvals. Check that no preexisting plugins, MCP servers or hooks will run. If the client cannot enforce read-only execution, use CLI or manual inspection instead.

Optional CLI setup (installs a tool outside the application; perform manually only if you authorize installation):
```powershell
Get-Command git,node,npm.cmd,codex -ErrorAction SilentlyContinue
git --version
node --version
npm.cmd --version
# If Codex is absent, review official installation docs and npm package first:
npm.cmd install -g @openai/codex
codex --version
codex --help
```
Use official Git/Node installers if needed, choose a Node version compatible with the existing lockfile and framework. The CLI install is not an app dependency installation. Do not run it if already using the desktop app. If `codex` is not found, reopen PowerShell and check PATH; `codex.cmd` may work with npm on Windows. If PowerShell blocks a script, do not disable machine-wide security policy. Sign in with ChatGPT, not an API key. Check current guidance at https://developers.openai.com/codex/cli and https://developers.openai.com/codex/windows. If sandbox setup requires OS permission, follow official guidance; do not bypass it.

## 3. Inspect before opening or trusting the existing repository
```powershell
Set-Location 'A:/Projects/Escapade'
git --no-optional-locks -c core.fsmonitor=false status --short --branch
git branch -vv --no-abbrev
git branch -a
git log -1 --format='%H %cs'
Get-ChildItem -Force -Name
Test-Path package.json
Test-Path package-lock.json
Test-Path prisma/schema.prisma
Test-Path prisma/migrations
Get-Command docker,ollama,python,code,codex -ErrorAction SilentlyContinue
```
Review existing `AGENTS.md`, `.codex`, `.agents/skills`, user Codex configuration, plugins and MCP settings before trusting them. Do not paste credentials, `.env`, `.npmrc`, secret remote URLs or database rows. Do not fetch, switch, reset, stash, build, install app dependencies or migrate. Main/master must be resolved with evidence and owner intent, not timestamps. If a command fails, report it. Inspect code only after confirming it contains no secrets you would send to a cloud coding agent.

Optional preflight (read script before running):
```powershell
Set-Location 'A:/Projects/Escapade-Codex-Starter-Kit-v2.0'
.\scripts\preflight.ps1 -RepoPath 'A:/Projects/Escapade'
```
Use manual commands if script execution is blocked. This is metadata inspection only; it does not prove runtime readiness.

## 4. First Codex session: read-only
In desktop app choose the local Escapade project and read-only permissions; disable network tools, MCP and automatic approvals. If using CLI, verify flags with `codex --help`, then:
```powershell
Set-Location 'A:/Projects/Escapade'
codex --sandbox read-only --ask-for-approval never -c 'web_search="disabled"' -c 'forced_login_method="chatgpt"'
```
If installed version uses permission profiles instead, use its read-only profile, not a combination of profile and legacy sandbox keys. Verify effective permissions in the interface. Do not grant access to unrelated folders or production data. Supply the kit documents as attachments if supported; otherwise paste the relevant docs, including PRD, DECISIONS, ARCHITECTURE, DATABASE, PRIVACY_AND_SECURITY, IMPLEMENTATION_PLAN and AGENTS.md. For CLI, paste MASTER_PROMPT.md and explicitly provide the separate kit path if readable; if sandbox cannot read it, paste needed contents rather than broaden permissions. No file copy to repo required. Paste MASTER_PROMPT.md. Request G0 audit and exact M0/M1 plan only. Stop for approval.

## 5. AFTER revised plan approval (not now)
- Confirm base commit, branch, clean worktree or an approved separate worktree. No reset/stash of existing work. Create a branch only if approved, e.g. `git switch -c chore/escapade-foundation` from agreed base.
- Compare and selectively merge `overlay/AGENTS.md`, `.codex/agents`, `.codex/config.toml`, `.agents/skills`, approved docs and PR template. Never overwrite existing files blindly. The default config is read-only; do not activate MCP or CI examples. Record approval in templates/approval-record.json, copy to an agreed path only if authorized. Restart Codex and verify discovery and effective permissions.
- For one approved write task, review `templates/config.workspace-write.toml.example` or choose workspace-write in the client, keep network disabled and reject escalation beyond scope. Restore read-only afterward. Do not combine legacy sandbox settings and default_permissions. Instructions are not security enforcement. Check inherited config and connectors separately.
- Start with bundled local skills. Review licenses, full SHAs, scripts and dependencies before installing external skills. See SKILLS.md and templates/skills-manifest.json. Use repository scope, not global installation.
- Inspect existing package scripts and dependency lifecycle scripts. In an approved disposable workspace, `npm.cmd ci --ignore-scripts` may be used after review; it still downloads/writes dependencies and is not G0. Enable only necessary reviewed lifecycle scripts. Do not silently rewrite lockfiles. Inspect actual lint/typecheck/test/build scripts before executing.
- Establish isolated local PostgreSQL/Supabase with synthetic data, separate migration/runtime roles, backups and a redacted target check. No production credentials or destructive migrations. Docker/Podman optional; review licensing/requirements. Ollama optional; check hardware, model license and download size before installing models. No mandatory external AI API.
- GitHub CI template remains `.yml.example`. Replace action refs with reviewed full SHAs, Node version and scripts; test isolated DB and E2E jobs before activation. Keep conventional CI free quota limits in view, no paid runners or API-based AI jobs. Merge/push/deploy and spending require separate approval.

## 6. Daily use
Use $plan-slice, then obtain exact approval; $implement-slice only afterward; $review-slice and $verify-release do not authorize changes or deployment. One primary agent, one approved reviewer when useful, no nested delegation. Report actual commands, exit codes, diffs and blockers. Do not claim unrun tests passed. Use standard speed and small tasks, review usage in current UI and pause at limits. Store a short handoff in approved docs only when write scope permits.

## 7. Official references
- https://developers.openai.com/codex/cli
- https://developers.openai.com/codex/windows
- https://developers.openai.com/codex/config-reference
- https://developers.openai.com/codex/subagents
- https://developers.openai.com/codex/skills
- https://developers.openai.com/codex/mcp
- https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan
- https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits
