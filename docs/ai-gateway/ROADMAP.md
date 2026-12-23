# IMAS-lab AI Gateway

Target branch: `IMAS_Lab_test_AI`. The current release uses one overall AI analysis per experiment. The historical notes below record prior implementation milestones.

| Stage | Implemented | Release evidence still required |
| --- | --- | --- |
| AI-01–03 | Baseline audit, Gateway, local runtime, Cloudflare assets | End-to-end staging run |
| AI-04–08 | Authorization, quotas and provider adapters. Local Ollama, verified Open WebUI and operator-token OpenRouter in the companion | Live provider acceptance. OpenRouter jobs admit verified free models and preapproved PUBLIC sources |
| AI-09–12 | Evidence adapters and ISAP profiles for E1–E6 and E7 method comparison. E4 preserves bounded reachability | Independent scientific acceptance |
| AI-13–15 | Single experiment analysis panel, export, existing archive, local ISAP jobs and report import | Published-browser acceptance |
| AI-16 / AI-16.3 | Explicit benchmark-backed assignments, pinned Ollama revisions, a bounded role schedule and reconciliation of evidence references | Real multi-model qualification and expert review |
| AI-17 | Durable local jobs, budget reservation, pause, cancellation and verified resume. The shared runner completed real E1 inference and verified all recovered checkpoints | Operator acceptance with the release deployment |
| AI-18 | Reference-checked ISAP drafts and [calculation checks](SCIENTIFIC_CONTEXT.md) for supported scientific reports | Expert review and coverage of additional modes |
| AI-19–20 | Offline acceptance scenarios and release gates | Full workflows and both real staging scenarios |

### Current rollout and verification

1. Close the local live ISAP E1 and E2 evidence before staging. Record model/connection, accepted stages, resume and budget outcomes. Synthetic fixtures do not qualify real models.
2. Stage the Cloudflare UI at an explicit HTTPS origin registered in the Windows companion. Validate connecting and denied browser access, and source/report file transfer.
3. Accept the live local Ollama and operator-token OpenRouter scenarios. Keep authorization, data classification and quota gates enforced. Cloudflare hosts experiments and the UI, while companion jobs and credentials are local.
4. During development run only affected tests. At the end run the complete **AI Gateway foundation** and **Verify IMAS_Lab (browser-only)** workflows, then the live staging scenarios before advancing production.

### Acceptance evidence, 2026-12-11

- The Windows checks passed for the AI Gateway contracts, project JavaScript and Python suites, built browser UI, operator workflows, and independent E2 references. In the E2 ISAP profile, the general experiment reproduced 74 packet facts. Removing an input record caused the source audit to reject the request.
- The full synthetic E1 trace completed 21 of 21 stages on local Ollama with `gemma4:e4b`. Continuation recovered four accepted stages after process termination and thirteen after the daily quota stopped dispatch. The bounded acceptance processes used an 80-call daily cap with the existing counters. The current runner revalidated the complete journal with zero provider calls. The report remains a scientific draft.
- A temporary Cloudflare Worker served the current UI. Its temporary-account asset limit required storing the E2 fixture as gzip and decompressing it in the Worker. The served bytes matched the original SHA-256. In Chrome, E4 ran from calculation through real Ollama inference and draft download. The Windows companion resumed the saved job after restart. A separate Chrome context blocked loopback, exported the source and imported the matching report. Requests from an unconfigured origin returned 403 and requests without a session returned 401.
- Keep operational acceptance open until both live staging scenarios and the specialist review are recorded. OpenRouter requires the operator's token and synthetic PUBLIC input preapproved for transfer.

## Historical baseline and integration points

The following baseline sections describe the original rollout. The status table and current operator guide govern the companion.

The branch was identical to IMAS_Lab_test when inspected. E1 state lives in gui/src/main.jsx (trace, Monte Carlo, campaign, sensitivity and Lyapunov); E3–E6 use gui/src/Research2027.jsx (terminal.result); E2 is routed to gui/src/automaticDecisions/AutomaticDecisions.jsx and specialized panels (separate study adapters are required, not the current UI configuration). Use completed immutable results, metric passports and statistical audit; not raw UI text or mutable parameters. E4 is a formal experiment, not a Monte Carlo probability estimate.

Inherited CI failures on baseline: E2 documentation integrity run 48150018144 (broken README.history.md link, inventory and protected blob mismatches); E2 R3 six scientific areas acceptance run 48150018075 (p2-catalog-summary exists but hidden, browser timeout). Do not weaken these checks or relabel protected scientific results to obtain green CI.

## Runtime contract

Three provider IDs: openrouter, ollama, openwebui. Ollama must distinguish local, cloud direct and cloud via local proxy. Open WebUI may itself route to cloud models; unknown execution locality is denied. Provider URLs and credentials will be administrative configuration only. No private server address is committed.
Internal generate contract takes registered connection/model IDs, messages, dataClass, explicit external consent, freeOnly and output limit. A budget reservation callback is required. SQLite local and a singleton SQLite-backed Durable Object implement persistent atomic reservations. The authenticated models route can discover OpenRouter only when both enable flags are set and quota is available. No generation endpoint exists. No automatic fallback or retries.
PUBLIC is not a trusted client assertion for future public inference; a server-side authorization/data policy is still required. RESTRICTED is denied in this foundation. LOCAL_ONLY requires verified local inference and local runtime; Cloudflare transit is not local-only. Free verification is a server registry attribute, not a client assertion.
The bootstrap bearer is an operator-only credential, not a user account mechanism. Do not embed it in GUI or localStorage. No LLM output is marked scientifically validated. Real AI calls stay blocked until acceptance.

## HTTP endpoints

GET /api/ai/health: minimal public status, including generationEnabled=false.
GET /api/ai/providers and /api/ai/models: disabled unless AI_GATEWAY_ENABLED=true, then require server-side AI_GATEWAY_OPERATOR_TOKEN (minimum 32 characters). Registry is empty by default; explicitly enabled OpenRouter discovery is available on /models. Other methods rejected. No CORS access.

## Local check

From gui: npm ci; npm run build; node server/localServer.mjs.
Default binds only to 127.0.0.1:4174, serving built SPA and same-origin API. No public listen, no remote access or tunnel setup in this release.
From repository root: node --test tests/js/aiGateway*.test.mjs.
To test protected read-only endpoints, supply AI_GATEWAY_ENABLED=true and a strong random AI_GATEWAY_OPERATOR_TOKEN in the server process environment (never commit or share the value). For Cloudflare use a secret binding, not a Vite variable. The production flag remains false. Worker config retains the existing Worker name; do not deploy this experimental branch over production without separate approval.

## Next steps

Close inherited regressions with separate reviewed changes; complete user authorization, deployment checks and security acceptance before exposing any live inference route. Implement real contract tests using fixtures, then explicitly authorized live tests with synthetic public input. Keep all seven requested OpenRouter IDs in the next provider allowlist; verify API availability and cost at runtime. Ollama and Open WebUI discovery must not pull/delete models or permit tool execution. Do not route protected operational datasets into any cloud provider.


## P0 implementation and acceptance

- AI-04.1: SQLite BEGIN IMMEDIATE (local) and Durable Object transactionSync (Cloudflare); one global named object per Worker environment. Atomic limits for fixed UTC day/minute, per subject/day and requested output tokens/day. Failed or cancelled calls are not refunded. Catalog calls also count conservatively. Budgets are per deployment; multiple deployments or other clients sharing a provider key can exceed the upstream account quota. Fixed minute buckets are not a sliding-window limiter. Protect database state from deletion, rollback or manipulation.
- AI-04.2: fixed HTTPS origin and two exact operations; no caller URLs or redirects, bounded bodies and timeouts, sanitized errors. P0 covers OpenRouter only; private Ollama/Open WebUI routes need separate policies.
- AI-04.3: strict server-side flags, secret binding, bounded quotas; no client-controlled API key or URL. Local quota path is absolute and must be outside served assets. Keep separate accounts/keys and provider-side cost guardrails; use synthetic public data only.
- AI-05.1-05.4: six chat model IDs and one Decisions model registered; the latter cannot enter chat. Catalog presence is not a health probe. Missing, duplicate, nonzero or malformed pricing and unknown text capabilities are excluded. Catalog validity for internal generation is 60 seconds; fresh catalog and zero provider price caps plus no model fallback. A response with unexpected cost or model is rejected; rejection cannot reverse charges already incurred. Dedicated provider-side spending safeguards and live tests are still required.
- P0 adds authenticated discovery only, no HTTP inference. Internal factories are callable by trusted server code with explicit subject and consent checks; no automatic execution and no external experimental data transfer from the GUI.
- Test command: node --test tests/js/aiGateway*.test.mjs tests/js/cloudflareHosting.test.mjs (Node 22.13+). Real local SQLite, concurrent processes, simulated Cloudflare storage interface and deterministic HTTP fixtures; no real API calls in CI. Actual Workers deployment and live OpenRouter contract acceptance are still pending.

### Operator configuration (not enabled in committed defaults)

The local Node gateway applies only the shared per-minute quota to `ollama-local`, including catalog requests. Its calls and output tokens do not consume the daily budgets below. Per-job budgets and per-response limits still apply.

AI_GATEWAY_ENABLED=true; AI_GATEWAY_OPENROUTER_ENABLED=true; AI_GATEWAY_OPERATOR_TOKEN and OPENROUTER_API_KEY are server secrets, never Vite variables. AI_GATEWAY_QUOTA_DB is a dedicated absolute path on local Node only, with existing private parent directory and outside gui/dist. Default limits: 50 calls/day, 20/minute, 50/subject/day, 204800 reserved output tokens/day. Overrides: AI_GATEWAY_DAILY_CALLS (1..1000), AI_GATEWAY_MINUTE_CALLS (1..20), AI_GATEWAY_SUBJECT_DAILY_CALLS, AI_GATEWAY_DAILY_OUTPUT_TOKENS. The 1000 cap is not an entitlement. The database is shared by all local processes using the same path. Do not copy it between deployments as a reset.
Cloudflare: AI_QUOTA binding and ai-quota-v1 SQLite migration. Do not deploy the test branch to the production Worker without approval. Use separately configured test environment/key; validate the migration and binding before enabling discovery.

### Existing CI problems

On d94f14e, Verify IMAS_Lab run 48154464533 failed frontend smoke (E1 relative decision Y-axis exact unit tick) and existing-python (encoding audit and documentation inventory); e2-parity passed. The later Windows GUI launcher run 48156898135 passed. P0 does not change scientific algorithms or weaken regression checks.

### P0 cross-platform test correction

Windows PowerShell / Node 24.15.0 user run on ccb35c2: 27/28 passed; concurrent SQLite test returned NaN when converting child stdout. The exact unexpected stdout was not captured in the original test, so the precise cause is unconfirmed. Replace inline Node -e with a standalone .mjs fixture, isolate the inherited NODE_TEST_CONTEXT, strictly validate each child's output, and independently verify committed global, per-subject and output-token counters in SQLite. Retain three processes and 30 reservation attempts with exactly 10 accepted. CI matrix: Ubuntu and Windows, Node 22 and 24.15.0. No production quota logic change. Acceptance depends on CI and local rerun.


## AI-05/AI-06 development iteration (v0.3.0-dev)

- AI-05.5: OpenRouter SSE, bounded UTF-8 framing, terminal marker/finish/cost checks. Internal synchronous onDelta callback emits draft text only; final result is never marked verified. No public SSE route.
- AI-05.6: explicit bounded fallback to up to two registered models on same connection, same locality and free status, only on provider unavailable/not available, each attempt reserves quota; no fallback after emitted text, rate limit, security or payment error. No auto retry of ambiguous network errors.
- AI-05.7: typed binary Decider request/response contract and disabled-by-default injectable adapter. No production transport until alpha schema and zero-price enforcement are verified. No authority to execute actions.
- AI-05.8: normalized reported usage and per-dispatched-call metadata audit to runtime stdout/Worker logs; no prompts, response text or credentials. Unknown token counts/cost stay null (not zero). Not a persistent billing ledger.
- AI-05.9: operator-only synthetic CLI smoke test (not run in CI); provider-side spending safeguards and explicit approval are required before running.
- AI-06.1-06.4: native Ollama /api/tags and /api/chat, local loopback (127.0.0.1:11434), direct cloud (https://ollama.com), cloud proxy through loopback. Local/proxy unavailable in Worker. Dynamic catalog, explicit exact model allowlists and eligibility, NDJSON stream and non-stream response, num_predict cap, no tools. Local model trust requires operator attestation, digest and no remote markers; this is not remote attestation. Disable cloud features and enforce egress blocking outside the app for genuinely isolated mode; proxy must never be treated as local. Ollama cloud cost remains unknown, no FREE_ONLY eligibility. Local free means no remote API tariff, not zero hardware cost.
- AI-06.5-06.9: additional /show and /ps metadata, native /generate, JSON Schema request integration, corrective parsing, durable local queue remain open. NDJSON implemented; concurrency guard only per adapter instance, not a global queue. Cloud JSON Schema unsupported according to official docs. Keep generation HTTP disabled.

All provider flags default false. Model list endpoints remain protected. Local/provider discovery uses shared quotas, each call reserves one. No arbitrary addresses, LAN routing, pulling or deleting models. Model names allowed in env comma-separated: AI_GATEWAY_OLLAMA_LOCAL_MODELS, AI_GATEWAY_OLLAMA_CLOUD_MODELS, AI_GATEWAY_OLLAMA_PROXY_MODELS. Corresponding flags AI_GATEWAY_OLLAMA_LOCAL_ENABLED, AI_GATEWAY_OLLAMA_CLOUD_ENABLED, AI_GATEWAY_OLLAMA_PROXY_ENABLED. OLLAMA_API_KEY for direct cloud; proxy uses local instance's own signed-in account. Local attestation flag AI_GATEWAY_OLLAMA_LOCAL_ATTESTED=true only after operator verifies cloud-disabled instance and external network policy. Cloud direct/proxy usage may incur charges under account plan; explicit operator authorization required for smoke. Local API is fixed loopback, not localhost aliases; LAN provider integration remains AI-07 or future network-policy work.

Live check from repo root: set server env including AI_GATEWAY_QUOTA_DB (absolute private DB path, shared with Gateway), AI_GATEWAY_LIVE_CHECK=true, provider key if applicable, Ollama allowlist/attestation if applicable. Run node gui/server/aiLiveCheck.mjs --live openrouter-default EXACT_FREE_MODEL_ID. For Ollama use ollama-local, ollama-cloud or ollama-proxy and exact discovered model ID. Never submit protected data. CLI sends fixed synthetic arithmetic text only and reports no generated text. No automatic live CI and no deployment.

### AI-06 additional internal functionality

AI-06.5: registered-model /api/show and local /api/ps, whitelisted metadata only, via internal inspectOllama with quota reservation. AI-06.6: NDJSON chat plus non-stream native /api/generate (one user prompt, optional system). AI-06.7: restricted JSON Schema subset (closed objects, arrays, primitive types; no refs or remote resolution) sent as format only to local Ollama. AI-06.8: cloud gets schema as text, independent strict JSON parsing and structural validation for all modes; optional single corrective generation with fresh quota, without reflecting malformed output. AI-06.9: shared bounded single-slot FIFO within one process, cancel waiting requests; persistent jobs/multiprocess queue and actual inference cancellation acceptance remain open (AI-17). Internal features only, no user-controlled schema or prompt HTTP endpoints. Structural validation is not scientific validation.

## AI-06 live smoke correction (v0.3.1-dev)

User Windows log: 44/44 offline tests passed; Ollama 0.40.4 / qwen3:1.7b discovered with thinking capability; live check failed BAD_PROVIDER_RESPONSE after 31.593 s with 256-token reservation. Actual response not captured, so truncation during reasoning is a hypothesis, not confirmed. Add explicit think=false for smoke only when advertised by catalog, 1024-token Ollama budget, precise errors for length/empty/thinking-only/incomplete output, explicit placeholder and missing model errors, and deterministic arithmetic check. Do not accept reasoning as final answer or truncated output. No automatic retry or live test run. Real local acceptance still requires user rerun.


## AI-07 / AI-08 (v0.4.0-dev)

Open WebUI local Node only: operator config AI_GATEWAY_OPENWEBUI_ENABLED=true, AI_GATEWAY_OPENWEBUI_ORIGIN (exact RFC1918 or loopback IPv4 HTTP(S) origin), OPENWEBUI_API_KEY, AI_GATEWAY_OPENWEBUI_MODELS (comma-separated exact IDs), AI_GATEWAY_OPENWEBUI_API_VERSION=api or api/v1. HTTP is denied unless AI_GATEWAY_OPENWEBUI_HTTP_ALLOWED=true; plaintext is not eligible for LOCAL_ONLY. API keys in plaintext are exposed on the network; use TLS with a trusted certificate or an isolated trusted test LAN and a dedicated revocable service credential. Never disable TLS verification. Local inference requires explicit AI_GATEWAY_OPENWEBUI_ATTESTED=true after server-side review of the allowlisted base models, external connectors, functions/pipes, global filters, tools and RAG. Client flags cannot prove what server executes. Use synthetic data only for initial checks. Do not commit the real origin or credentials. Unknown models cannot generate. No Worker access to LAN, no port forwarding. Tunnel/VPC and actual server health/load measurements remain open. No server API generation exposed via HTTP.

Operator-only smoke: node gui/server/aiLiveCheck.mjs --live openwebui-local EXACT_MODEL_ID (with AI_GATEWAY_LIVE_CHECK=true and configured secret/allowlist/quota DB). Uses a fixed arithmetic prompt and checks answer. Model list endpoint requires operator bearer and explicit provider flags. For model ID discovery use /api/models (or version-specific /api/v1/models) from trusted local operator environment, without exposing keys in logs.

AI-08 internal router selects by explicit role/manual assignment, LOCAL_ONLY, LOCAL_FIRST, FREE_ONLY, CLOUD_ONLY, HYBRID and optional ranked candidates, required capabilities and minimum known context. Same trust/cost/location class fallback only on unavailable errors before output, max 3 total attempts, separate reservations. No local-to-cloud failover. HYBRID is an explicit per-role selection primitive, not a workflow. Quality scores and comparative evaluation not invented. Actual provider availability remains unverified; offline fixture tests are not live trials.

Operator discovery without inference: node gui/server/aiLiveCheck.mjs --list openwebui-local with explicit live-check flag, connection configuration and quota DB. Unallowlisted IDs are discoverable to the operator but have unknown location and eligible=false. The smoke question no longer includes its answer. Provider flags reported by /providers indicate requested configuration, not successful connectivity or generation. Provider-advertised multimodal support is distinguished from Gateway-supported text operations.

## v0.4.1-dev corrective iteration
User run on 4d27db1: 55/55 offline tests; Ollama transport completed (9.402 s, 41 input/63 output tokens) but exact answer check failed. Direct request with shorter prompt and temperature=0 returned digit 4 (29 input/2 output). Exact failed response unavailable; no claim of arithmetic error. Match successful direct prompt and temperature; differentiate format mismatch from numerical mismatch, validate CLI ID before discovery. Open WebUI catalog 15 IDs and successful qwen3-8b:latest smoke (50.796 s, 33/169 tokens). Earlier BAD_PROVIDER_CONFIG followed a PowerShell command entered as the model ID. Single observations, not comparative benchmarks. Normalize npm audit JSON text, rename screenshot README while preserving content, explicit E1 tick formatter and diagnostic without weakening test. Full regression acceptance pending.


## AI-09–AI-12 first scientific evidence slice

AI-09: internal ExperimentAnalysisPacket v1, immutable JSON snapshot, canonical SHA-256 source/packet, explicit runId/sourceCommit, model version, configuration, source path and metric passport. E1 supports complete trace and Monte Carlo only; campaign/sensitivity/ablation need dedicated adapters. E2 supports the existing imas-e2-result-v1 contract for A1–A6; older native panel formats require explicit mapping and are not silently accepted. E3/E4/E5/E6 consume native complete exports and repeat existing internal metric/statistical audits. E2 contract validation is not independent numerical replay. SHA-256 detects modification, not authenticity or a trusted Git provenance attestation.

AI-10: typed fact registry, stable packet-scoped IDs, exact source JSON pointers, scope, units, denominator, undefined values, intervals and adjusted p-values. Recompute matched baseline-minus-method differences for paired E3/E5/E6. No cross-scenario comparison or unsupported inference. Explicit scenario selection only; include all selected facts and limitations, reject oversized context instead of silent truncation. Source export size capped at 32 MiB; context byte budget is not a token counter.

AI-11: six experiment-specific profiles, synthetic data and model limitations preserved, E4 formal bounded reachability never interpreted as probability. AI-12: closed JSON claims contract; exact evidence matching (including unit, interval endpoints, alpha and kind), reject duplicates or absent/out-of-context IDs, packet identity checks. Reports contain only selected typed facts from the registry; no unrestricted LLM narrative treated as verified. Evidence coverage here is selected fact count divided by supplied fact count, not scientific completeness or claim recall. Independent scientific review, full semantic/statistical interpretation and external calibration remain open.

Internal analyzeExperiment invokes existing Gateway and rechecks output. No HTTP inference endpoints, no GUI data transmission, no actual experiment uploads to providers. Tests use actual synthetic native models plus isolated provider fixtures. Current source adapters cover only explicitly supported modes; unsupported exports fail closed.

Additional acceptance: exact four E1 methods, expected native E3/E5/E6 scenario/effect counts and unique effect keys; rederive context membership during validation. Offline operator CLI: node gui/server/aiEvidenceCheck.mjs E3 PATH_TO_EXPORTED_JSON RUN_ID SOURCE_COMMIT (the actual source commit, not necessarily current HEAD). Never sends input to a provider. Browser E1 uses an explicit SVG tick renderer and stable semantic selector; acceptance still requires one visible exact unit tick. No change to numerical data or axis domain.


## P0 iteration 6: native adapters and controlled Russian narrative

Baseline 71dc482: both AI Gateway (69 x 4) and Verify IMAS_Lab succeeded. P0 expands E1 native one-factor/factorial/ablation/P2/pilot/campaign exports, reconstructs the plan and aggregate evidence from archived run records; this is not an independent rerun of the stochastic model. E2 native general and classic MC exports and ExtendedStudyPanel full-series exports (mcExtended, sensitivity, robustness, optimization, dynamics, queue) are handled with explicit version/plan/primary-table checks. E2 specialized auxiliary reports, static catalogs, external-data and batch archives are not generally covered; unknown/unmapped schemas and unsupported modes fail closed. Native exports without embedded commit retain operator-declared commit, not authenticated provenance. Primary row field allowlist does not establish a full inventory of every metric in a specialized study.

AI-10.4: deterministic grouping by experimental scope (excluding per-metric defined sample count), explicit group selection, no silent byte-budget truncation; all selected facts appear in a deterministic appendix, report reports omitted scope, missing mandatory model highlights and unhighlighted groups. Mandatory rules cover undefined quantities, bounded reachability, negative signed contrasts, intervals containing zero, adjusted p, bounds and selected risk/criterion flags. Coverage refers to registered facts, not all source facts or scientifically exhaustive conclusions.

AI-11.3 / AI-12.4 / AI-12.5: separate internal analyzeNarrative interface. LLM selects typed evidence references with exact allowed interpretations; controlled Russian report sections and deterministic facts, no free prose presented as verified. Exact semantic check denies invented significance, reversal of sign, causal claims or out-of-scope conclusions. p<alpha / p>alpha distinguished, equality deliberately deferred to native test rule; no equivalence from non-rejection, no causality from CI or p. E4 bounded logical verdict only. No scientificAcceptance or operationalApproval. No real LLM calls and no HTTP generation. Full linguistic/semantic validation of unrestricted prose, independent statistical/scientific expert review, advanced context partition orchestration and remaining native auxiliary adapters are open.

P0 follow-up: E2 sensitivity/robustness comparison and known paired contrast tables, native global Sobol/Morris/Shapley fields, finite-grid optimization summary explicitly mapped and reconstructed. Reported bound diagnostics are not upgraded to analytical guarantees. Added sourceInventory with section/row linkage and unlinked numeric/null column counts (which may be coordinates or diagnostics, not missing scientific metrics). Coverage never claims full original-source coverage. Offline aiEvidenceCheck.mjs accepts optional --groups to list exact context group IDs. Scope selection retains full evidence groups; no silent truncation.

## AI-13–AI-15: local operator UI

Baseline 2b83fa8: AI Gateway 93 x 4 and Verify IMAS_Lab passed. Implemented shared settings dialog and per-experiment analysis panel for E1–E6, explicit source capture or native JSON import, source identity, preparation without provider calls, group selection, controlled Russian report, evidence inspection, coverage, explicit IndexedDB archive and JSON/Markdown/minimal DOCX exports, same-packet/context comparison. Local opt-in loopback only, bearer and origin checks, one process slot, no arbitrary prompts or client-controlled provider URLs, revalidation before local-only generation. Cloud metadata discovery is explicit; public generation remains blocked. Real provider acceptance, multi-user sessions, durable jobs, full auxiliary adapters, unrestricted prose verification remain open. See OPERATOR_UI.md for setup and limitations.

AI-13–15 follow-up: exact adversarial HTTP tests use the raw Node HTTP client rather than Fetch-normalized headers; added full Chromium operator workflow fixture, same-context repeat comparison and reload persistence, bounded archive 100 entries / 64 MiB total, re-confirmation after changing model or generation parameters. Test-only dependency injection never changes production environment defaults.

Local configuration: server-only ai-secrets.local.json ignored by Git; tracked blank template, exclusive initialization, fixed allowlist, restart applies edits, configurable loopback Ollama port, no secret injection into Vite. Optional trusted local operator session is explicitly opt-in and not multiuser authentication. See LOCAL_SECRETS.md.

Ollama Proxy integration: local cloud aliases are exposed separately in GUI; only operator-approved PUBLIC source SHA-256 and per-request explicit external consent allow proxy inference. Local-only attestation conflict preserved, direct cloud credentials are never sent to loopback, no provider fallback, cloud archive provenance. Synthetic CLI listing no longer requires LIVE_CHECK; generation still does. Proxy does not bypass billing. See OLLAMA_PROXY.md. Live acceptance pending.

Correct browser test environment: prior Verify run 48297813766 failed at LOCAL_JSON_ORIGIN_REQUIRED. Filter insecure Chromium launch flags from the operator test and assert actual Origin header; production same-origin checks unchanged. This is a suspected test-harness cause until new browser CI confirms. Disabled proxy public policy no longer parses the inactive source allowlist, preserving offline preparation.

## LOCAL-FIRST initial implementation

See [LOCAL_FIRST.md](LOCAL_FIRST.md). Operator evidence: 8/8 Open WebUI direct and Gateway synthetic smoke passes; 120 s limit was exceeded on one direct trial. Add bounded local-only timeout 300 s default and versioned six-case synthetic benchmark with durable per-trial quota, JSONL checkpoint, deterministic scoring and preliminary role candidate gates. No live calls by CI, no scientific qualification or automatic assignment. HTTP benchmark explicit synthetic-only; TLS acceptance pending. AI-16 coordination and AI-17 persistent jobs remain open.

LOCAL-FIRST corrective: verify the paired benchmark report and journal and resume the exact remaining prefix, with explicit retry of a terminal transport failure and separate coverage and accuracy denominators. AI-17 can rebuild a resumable pair offline from surviving JSONL records. AI-16.2 imports verified pairs into a model competence registry, with independent series evidence and preliminary role candidates. See [LOCAL_FIRST.md](LOCAL_FIRST.md).

Operator browser acceptance uses a deterministic provider fixture. The default 200-step E1 trace exceeds the 16 MiB operator request limit and is rejected before upload. A completed 20-step trace exercises packet preparation, a checked conclusion, DOCX export, archive persistence and report comparison. Support for larger sources remains open.

AI-16.2 follow-up: explicit offline single-series role plan verifies benchmark pair, candidate gates, five manual selections, distinct critic model ID and SHA-256 provenance, and emits a proposed dependency graph without dispatch or authorization. AI-16.3 executable coordinator, role-specific evidence handoff, reconciliation, operational acceptance and multi-connection plan support remain pending.


## AI-18.1–AI-18.6 pilot: ISAP scientific analysis

See [ISAP_PILOT.md](ISAP_PILOT.md). Add opt-in local E1 trace workflow with
twenty deterministic scientific views and a separate synthesis request, server-owned
model context and profile identifiers for the ten E1/E2 directions. Only e1.trace
is executable; other profiles fail closed. Local file input avoids the 16 MiB
browser operator request cap, without changing that cap. Plan/source/context hashes,
explicit operator approval, registered local-only Gateway and per-call quota and
timeout are retained. Output free prose is a reference-checked unreviewed draft,
not the existing evidence-checked narrative or scientific acceptance. The source
audit is not independent numerical replay. Full ISAP schemas, all E1/E2 adapters,
token-aware partitioning, semantic/numerical claim validation, role execution
(AI-16.3), durable jobs (AI-17), UI integration and live scientific acceptance
remain open. Tests include a default 200-step E1 regression and a deterministic
provider fixture; no real inference in CI.

### AI-17 / AI-18 corrective: long local ISAP sequences

Operator acceptance on ce3e7f7: actual qwen3:1.7b generation 234930 ms,
3590 input / 957 output tokens; next stage denied MODEL_CATALOG_EXPIRED.
Keep the adapter's 60-second freshness guard, reconstruct an authorized local
session for each unfinished stage, charge catalog and inference quotas, and pin
connection/model ID. Persist the verified response prefix in an exclusive local
journal, validate exact identity and stage hashes on resume, reject modified or
foreign checkpoints, and do not retry failed generation automatically. Existing
plan hashes and source identity are unchanged. This is a local CLI pilot, not
general job scheduling or exactly-once inference; no semantic acceptance.
Regression exercises a real adapter with simulated elapsed time and transport
failure, model becoming ineligible, resume, exclusive lock and altered entry.

### AI-17.1 transport deadline correction

Operator confirmed stage 0 persisted and resume succeeded; stage trust failed PROVIDER_NETWORK_FAILED at 300757 ms despite a verified 600000 ms local budget. Replace default Node fetch only for configured local Ollama with bounded, abortable node:http loopback requests, avoiding the independent Undici header/body deadlines. Keep local-only model checks, per-call quotas, 60s discovery freshness, absolute deadline, plan and checkpoint schema. Add loopback HTTP regression with delayed headers, redirect refusal and cancellation; log block start. Real 600s model acceptance remains pending.

### AI-17.2 / AI-18.4 corrective: structured ISAP generation

Operator on 40a2b6e2 confirmed 13 tests, successful 390288 ms trust stage, then HTTP success but ISAP_DRAFT_INVALID on attack. Use the existing Ollama constrained schema and strict ISAP semantic-reference checks, distinguish structural reasons, allow one bounded corrective regeneration, and persist local diagnostic attempt records separately from accepted checkpoints. No transport retry, quota bypass, source or plan changes. The rejected historical answer is unavailable. Tests cover schema propagation, evidence reference rejection, correction, persistent attempt records and exhausted retry. Live scientific acceptance pending.
