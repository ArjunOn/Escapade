> Development is authorized under AGENTS.md. Older G0/G1 instructions below describe the original starter-kit review. Follow DEVELOPMENT_PROGRESS.md for current status.

# Public skill sources and installation
Source pages located on 2026-11-26; availability of the specific revision, licensing and dependency scripts not audited. A public repository is not permission to execute or redistribute its content. Install only after G1. See templates/skills-manifest.json.

## Recommended first set
- obra/superpowers: brainstorming, writing-plans, test-driven-development, systematic-debugging, requesting-code-review, verification-before-completion. These may refer to companion skills or a plugin harness; inspect dependencies and choose inline execution if unsupported.
- anthropics/skills: frontend-design, webapp-testing (may require Python/Playwright; don't run arbitrary helper scripts without review).
- vercel-labs/agent-skills: vercel-react-best-practices (directory react-best-practices), web-design-guidelines.
- supabase/agent-skills: supabase-postgres-best-practices.
- mattpocock/skills: grill-me + grilling if supported. Discovery completed; optional for unresolved decisions. Review its dependency invocation compatibility; if unsupported, use the local planning role.

## Safe acquisition process (after approval)
1. Pick a repo and inspect its releases, LICENSE files and relevant skill folder in GitHub. Record owner, full revision SHA, license, paths and review date. Inspect all referenced scripts/resources and external URLs; avoid instructions that conflict with approval gates. Do not approve merely by source reputation.
2. Clone outside project into a disposable review folder; no execution of files. Example: `git clone https://github.com/obra/superpowers.git A:/Projects/skill-review/superpowers`; `git -C A:/Projects/skill-review/superpowers checkout --detach <REVIEWED_FULL_SHA>` (replace placeholder; verify commit). Repeat for selected repos. Copy reviewed whole skill folders plus applicable license/notice files into `.agents/skills/<skill-name>/` only once approved, preserving relative references. Use repository-scoped skills only; do not duplicate identical names in user scope. Record revision and installed path. Inspect dependencies; skip if incompatible. Keep third-party notices, do not publish restricted skills.
3. Optional installer: https://github.com/vercel-labs/skills. Inspect and pin the exact npm package version first, then check `npx skills@<REVIEWED_VERSION> --help` and `npx skills@<REVIEWED_VERSION> add --help` in a disposable environment. This executes npm code; requires explicit approval. `add <repo> --list` is a discovery option and `--skill <name> -a codex` is an example selection; verify installed CLI syntax. Prefer manual pinned copy when installer does not reliably pin upstream. Never use blind latest/yes/global installs.
4. Restart Codex; inspect the skill selector or use `$skill-name` and verify the actual SKILL.md path. If agent claims use, require actual SKILL.md path and revision. If unavailable, follow local workflow and disclose fallback. Update only through reviewed diff, not automatic refresh.

## Sources
https://github.com/obra/superpowers
https://github.com/anthropics/skills
https://github.com/vercel-labs/agent-skills
https://github.com/supabase/agent-skills
https://github.com/mattpocock/skills
https://github.com/vercel-labs/skills
https://developers.openai.com/codex/skills
https://developers.openai.com/codex/subagents
https://developers.openai.com/codex/guides/agents-md

## Plus-efficient adoption
Begin with the six bundled Escapade skills (no third-party dependencies). Add only planning, TDD and verification skills when the audit identifies a need; then debugging, design and database guidance as relevant. Third-party skills may require other harnesses or scripts; check actual SKILL.md and supporting references at a pinned revision. Do not install duplicate names or grant automatic execution. The manifest is an inventory, not an approval or lockfile. No external skill revision has been reviewed in this conversion.
