# Escapade development instructions

The product owner has authorized autonomous development of the M0–M10 roadmap. Start with docs/DEVELOPMENT_PROGRESS.md and verify the next executable task against docs/IMPLEMENTATION_PLAN.md, docs/PRD.md and docs/DECISIONS.md.

Work in an isolated branch and preserve existing local work. Run focused tests against synthetic data, record actual results, and advance to the next dependency-ready task. Keep Supabase Auth separate from application identity. Authorize every protected operation at the server. Use exact currency minor units and deterministic schedule and itinerary validation.

Use included ChatGPT Plus and zero additional spending. Use an isolated development database. Keep provider integrations disabled until their credentials, consent, privacy and cost boundaries are verified. Production data, real transactions, paid services, protected branch pushes and production deployment require separate authorization. Consumer AI may carry out a reversible action the user asks for and must then report the result with an undo (ADR-026). It must confirm irreversible or destructive actions first and may use only permission-checked tools.
