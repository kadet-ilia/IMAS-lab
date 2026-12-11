# ISAP v1 — first executable scientific-analysis slice

This is a local CLI pilot, not a replacement for the existing verified narrative UI.
The universal profile identifiers are registered for E1/E2; only e1.trace is enabled.
The E1 adapter implements all twenty requested analysis blocks with source paths,
whole-horizon summaries and explicitly selected rows. Full source stays local.
The packet is rebuilt and audited; this is not independent numerical replay.
The mathematical context is model-specific (T1/T2); formulas and model paths are
bound to the operator-declared source revision. Source hashes are not authenticity attestations.

## Run on a local machine

Node.js 22+; existing local secret configuration, quotas and provider attestation.
Generate a complete E1 trace with the original kernel (not a compact AI view).
Example from repository root (PowerShell):

    node --input-type=module -e "import {simulateRun} from './gui/src/trustEngine.js'; import {writeFileSync} from 'node:fs'; writeFileSync('e1-trace.json',JSON.stringify(simulateRun({},'collusion',0,0,true).result),{flag:'wx'});"
    $commit = git rev-parse HEAD
    node gui/server/aiIsap.mjs --prepare e1-trace.json e1-local $commit e1-isap-plan.json
    $plan = Get-Content e1-isap-plan.json -Raw | ConvertFrom-Json
    node gui/server/aiIsap.mjs --live e1-trace.json e1-local $commit e1-isap-report.json ollama-local YOUR_MODEL_ID $plan.planSha256

The offline prepare call performs no discovery or inference. Inspect the plan,
source hash, block coverage and context sizes before live dispatch. Live requires
AI_GATEWAY_ENABLED, AI_GATEWAY_LOCAL_ANALYSIS_ENABLED, AI_GATEWAY_LIVE_CHECK
and the existing local provider policy. Use an actual registered model ID.
Twenty block calls plus one cross-block synthesis call on success. Each unfinished
stage opens a new configured local Gateway, discovers the same model and reserves
both catalog and inference calls (42 reservations for a fresh complete run).
The 60-second catalog TTL is unchanged. No cloud fallback, model substitution,
quota bypass or automatic transport retries. If a quota or provider error occurs, stop and
repeat the identical command after resolving the cause; completed stages are retained.
The output path plus ".checkpoints" is a private local directory with job.json,
stage-NNNNN.json files and an exclusive owner.lock. Each validated result is synced
and published without overwrite. Resume verifies job identity, ordered stage hashes,
and exact context references before any provider call. A hard crash can leave
owner.lock: check that its recorded PID is no longer an active owner before manually
removing only the lock. Pending temp files are not treated as completed stages.
No exactly-once guarantee for a provider response lost before durable publication.
The directory must reside on a local filesystem supporting hard links (e.g. NTFS).
Keep the source commit from the original plan; do not relabel an old trace using
a new HEAD. A plan prepared by ce3e7f7 remains valid: request construction is unchanged.
Quotas count discovery too; default minute limit may stop a fast series and previous
reservations may exhaust the daily budget. Resume after the configured quota resets.
The output path must not exist. The report JSON contains Markdown in its text field. The synthesis uses compact deterministic evidence rather than prior unreviewed prose.
For short contexts the 24000-byte limit is NOT a tokenizer or context guarantee.
A source or block exceeding a bound fails explicitly. Do not truncate silently.

## Validation boundary

The LLM receives model context, parameters, one block, typed evidence and the
context hash. It returns observations, interpretation, limitations and conclusion.
The validator checks exact schema, hash echo, block ID and reference membership.
It cannot verify semantic correctness or every numeric assertion in free prose.
All prose is prominently marked reference_checked_unreviewed_draft. The
deterministic evidence accompanies the draft. scientificAcceptance,
operationalApproval, semanticValidation, completeSourceCoverage are false.
No browser/server HTTP interface changes; no multi-agent role dispatch yet.
The pilot deliberately does not enable E2 or silently apply E1 assumptions there.
Planned next: native profiles and metric contexts; bounded multi-role coordinator
(AI-16.3), broader durable jobs (AI-17), deterministic claim verification and
cross-block semantic review; UI/export and independent scientific acceptance.

Offline tests:

    node --test tests/js/aiGatewayIsap.test.mjs

The provider fixture tests actual Gateway contract dispatch, not real LLM quality.

## Long local Ollama requests

Node local runtime now uses a dedicated node:http loopback transport for ollama-local only. It has no independent 300-second header timeout; fixedTransport and Gateway retain the configured absolute time limit (120–600 s), bounded response size and cancellation. The URL and method allowlists, no redirect, no credentials and no cloud fallback remain enforced. The CLI logs stage_started with the block and time budget before generation. Existing plans and checkpoints remain compatible. The suspected cause of the operator's 300757 ms failure at a configured 600000 ms is the Undici default timeout; the original low-level exception was not recorded. The correction does not establish that the model can finish every block within 600 s. No automatic transport retries or new quota allowances.

## Structured generation and bounded correction

After operator evidence on 40a2b6e2, trust completed in 390288 ms and attack completed at the provider but failed ISAP_DRAFT_INVALID. Original rejected text was not retained; exact historical validation reason is unknown. Use existing Ollama JSON Schema format for each new request; retain all strict ISAP checks including context hash, block identity and evidence membership. At most one corrective attempt per unfinished stage per invocation, only for STRUCTURED_RESPONSE_INVALID or ISAP_DRAFT_INVALID. Both attempts use ordinary discovery and generation quotas; the correction uses original source evidence and explicit trusted constraints, never the malformed response. No retry on transport, cancellation or quota failure. Attempt records are local attempt-*.json files with hashes, outcomes, usage, and invalid raw text only when returned by the Gateway; schema-invalid responses rejected inside Gateway have no raw text. They are diagnostic, not trusted stages, and are not used on resume. Existing plan and stage checksums remain unchanged. Reports count validated logical stages in providerCalls/providerCallsThisRun; generationAttemptsThisRun counts generate invocations including rejected/denied ones, not all historical physical provider calls. No scientific acceptance implied.
