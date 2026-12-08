# IMAS-lab AI Gateway — v0.1 foundation

Target branch: IMAS_Lab_test_AI. Baseline: 7ba2b7748785d7d7e2b7af2cd7d1ae6fc25c1041.
Separate from the scientific model versions. No numerical or experimental code changes.
This iteration introduces a disabled-by-default foundation, not a released analysis feature.

| Stage | Status after foundation commit | Remaining acceptance |
|---|---|---|
| AI-01 | baseline and integration audit recorded | regression CI, inherited failures |
| AI-02 | internal core, registry, normalized errors, generation contract | streaming, discovery and concrete adapters |
| AI-03 | Worker and loopback Node runtime | real deployment smoke test |
| AI-04 | fail-closed bootstrap authorization and data policy | user sessions/roles, durable quotas, network policy, secret provisioning, security review |
| AI-05 | planned | OpenRouter (six chat models + separate Decider adapter), free-only verification |
| AI-06 | planned | Ollama local, cloud direct and cloud proxy |
| AI-07 | planned | Open WebUI API, approved LAN route or private tunnel |
| AI-08 | planned | discovery, capabilities, routing and bounded fallback |
| AI-09–AI-12 | planned | E1–E6 adapters, evidence, profiles, validation |
| AI-13–AI-15 | planned | UI, history and export |
| AI-16–AI-18 | planned | agents, persistent jobs, comparison and research assistant |
| AI-19–AI-20 | planned | evaluation, release gates |

## Baseline and integration points

The branch was identical to IMAS_Lab_test when inspected. E1 state lives in gui/src/main.jsx (trace, Monte Carlo, campaign, sensitivity and Lyapunov); E3–E6 use gui/src/Research2027.jsx (terminal.result); E2 is routed to gui/src/automaticDecisions/AutomaticDecisions.jsx and specialized panels (separate study adapters are required, not the current UI configuration). Use completed immutable results, metric passports and statistical audit; not raw UI text or mutable parameters. E4 is a formal experiment, not a Monte Carlo probability estimate.

Inherited CI failures on baseline: E2 documentation integrity run 48150018144 (broken README.history.md link, inventory and protected blob mismatches); E2 R3 six scientific areas acceptance run 48150018075 (p2-catalog-summary exists but hidden, browser timeout). Do not weaken these checks or relabel protected scientific results to obtain green CI.

## Runtime contract

Three provider IDs: openrouter, ollama, openwebui. Ollama must distinguish local, cloud direct and cloud via local proxy. Open WebUI may itself route to cloud models; unknown execution locality is denied. Provider URLs and credentials will be administrative configuration only. No private server address is committed.
Internal generate contract takes registered connection/model IDs, messages, dataClass, explicit external consent, freeOnly and output limit. A budget reservation callback is required. No runtime wires it in this release. No generation endpoint exists; no requests leave the system. Production quota management must be persistent and atomic across instances. No automatic fallback or retries.
PUBLIC is not a trusted client assertion for future public inference; a server-side authorization/data policy is still required. RESTRICTED is denied in this foundation. LOCAL_ONLY requires verified local inference and local runtime; Cloudflare transit is not local-only. Free verification is a server registry attribute, not a client assertion.
The bootstrap bearer is an operator-only credential, not a user account mechanism. Do not embed it in GUI or localStorage. No LLM output is marked scientifically validated. Real AI calls stay blocked until acceptance.

## HTTP endpoints

GET /api/ai/health: minimal public status, including generationEnabled=false.
GET /api/ai/providers and /api/ai/models: disabled unless AI_GATEWAY_ENABLED=true, then require server-side AI_GATEWAY_OPERATOR_TOKEN (minimum 32 characters). Registry is empty. Other methods rejected. No CORS access.

## Local check

From gui: npm ci; npm run build; node server/localServer.mjs.
Default binds only to 127.0.0.1:4174, serving built SPA and same-origin API. No public listen, no remote access or tunnel setup in this release.
From repository root: node --test tests/js/aiGateway*.test.mjs.
To test protected read-only endpoints, supply AI_GATEWAY_ENABLED=true and a strong random AI_GATEWAY_OPERATOR_TOKEN in the server process environment (never commit or share the value). For Cloudflare use a secret binding, not a Vite variable. The production flag remains false. Worker config retains the existing Worker name; do not deploy this experimental branch over production without separate approval.

## Next steps

Close inherited regressions with separate reviewed changes; implement durable quotas/authorization and provider network policy before wiring any live adapter. Implement real contract tests using fixtures, then explicitly authorized live tests with synthetic public input. Keep all seven requested OpenRouter IDs in the next provider allowlist; verify API availability and cost at runtime. Ollama and Open WebUI discovery must not pull/delete models or permit tool execution. Do not route protected operational datasets into any cloud provider.
