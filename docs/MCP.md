# MCP: optional, development-only, least privilege

The current project configuration starts with web search disabled and has no project MCP servers configured. Local Git, source inspection, synthetic fixtures, and offline verification are sufficient for routine development. Connect an external tool only when a specific authorized task needs it, and only after its identity, authentication scope, available tools, data handling, and cost are understood.

- GitHub: prefer read-only repository scope for source inspection. Do not enable write tools, PR creation, or protected branch access as part of routine development.
- Supabase: use an isolated synthetic development project only. Verify the project reference, role, permissions, and tool behavior. Never use a service-role key or production project. Read-only queries can still expose private data.
- Figma, browser automation, and documentation retrieval are optional. Prefer local tests when they provide sufficient evidence. Development tools are separate from Escapade's consumer runtime.

If a server is required, review its official source and exact configuration first. Add only the required entry to the existing `.codex/config.toml` without overwriting settings. Use supported secure authentication and the smallest useful tool allowlist. Keep approval prompts enabled, use synthetic data, and disconnect if scope or behavior is unclear. Never commit credentials. The example in `templates/mcp.readonly.toml.example` is inactive and is not permission to connect a server.

External integrations remain disabled by default. The owner’s standing development authorization removes routine task approvals, but does not authorize external spending, production access, sharing private data, or a provider activation that needs separate credentials, consent, eligibility, or cost review.

Sources:

- https://developers.openai.com/codex/mcp
- https://github.com/github/github-mcp-server/blob/main/docs/server-configuration.md
- https://supabase.com/docs/guides/ai-tools/mcp
