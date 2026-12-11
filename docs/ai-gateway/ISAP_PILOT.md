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
Twenty block calls plus one cross-block synthesis call on success; each is subject to existing quota
reservation and timeout. No retries, cloud fallback, automatic provider selection,
or quota bypass. The default minute quota is twenty calls; a fast batch may hit it before synthesis and abort. A failed stage aborts and no complete report is published. Durable partial resume is not implemented.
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
(AI-16.3), durable checkpoints (AI-17), deterministic claim verification and
cross-block semantic review; UI/export and independent scientific acceptance.

Offline tests:

    node --test tests/js/aiGatewayIsap.test.mjs

The provider fixture tests actual Gateway contract dispatch, not real LLM quality.
