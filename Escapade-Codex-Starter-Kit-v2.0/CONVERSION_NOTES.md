# Conversion notes v1.0 → v2.0
The original 47-file kit was copied into a separate directory. PRD.md and DECISIONS.md are preserved byte-for-byte. Architecture, database, API, security, design, roadmap, risks, tests and M0/M1 plan are preserved unchanged. The tool change affects developer workflow only, not the 25 ADRs or the consumer AI architecture.

- Converted 12 Cursor Markdown agents into Codex TOML custom agents with the original instructions and stricter sequential delegation guidance.
- Converted five command templates into repository skills; retained original vertical-slice skill. Folded both Cursor rules into portable AGENTS.md.
- Added proposed read-only project config and inactive workspace-write template; converted MCP JSON to disabled TOML and added optional disabled official docs endpoint.
- Updated Windows preflight, Windows guide, workflow/skill/MCP docs, README, master prompt, status and manifests. Preserved inactive GitHub CI and PR template. No third-party code installed or fetched into kit.
- Budget strategy: no separate paid AI tools, paid credits/resets or API authentication; local deterministic tools and tests first. One active spawned agent maximum, none in G0; model not pinned. No unattended background jobs.

Official references checked 2026-11-26: https://developers.openai.com/codex/subagents ; https://developers.openai.com/codex/skills ; https://developers.openai.com/codex/config-reference ; https://developers.openai.com/codex/mcp ; https://developers.openai.com/codex/windows ; https://developers.openai.com/codex/cli ; https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan ; https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits. Some official URLs redirect to learn.chatgpt.com. Config syntax is documentation-based and must be tested on the installed version. Third-party repo sources retained from original manifest, not a fresh license or revision audit.

The extracted v1.0 source was compared to the original ZIP; all 47 files matched. No unsupported depth-limit setting is included; the no-nested-delegation restriction is an instruction rather than a hard configuration limit.
