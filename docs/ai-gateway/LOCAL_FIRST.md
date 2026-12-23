# LOCAL-FIRST — локальная эксплуатационная приёмка

## Поступившие свидетельства (2026-12-10, результаты оператора)

Open WebUI 0.13.0: каталог 15 уникальных моделей, два API маршрута. 8/8 прямых арифметических smoke и 8/8 Gateway smoke: формат и ответ правильны, finish stop в прямом тесте. Это не независимая верификация размещения весов, не научная квалификация и не сравнительный benchmark. Оператор установил ATTESTED=true. HTTP остаётся plaintext, научные данные LOCAL_ONLY через него запрещены. Реальный IP, ключи и журналы в репозиторий не добавляются. Облачные контуры оставлены резервом, не активируются benchmark.

| Model ID | direct ms | Gateway ms |
| --- | ---: | ---: |
| qwen3.6-35b:latest | 121612 | 82197 |
| qwen3.8-27b:latest | 72291 | 72198 |
| gemma4-26b:latest | 79309 | 8172 |
| glm-4.7-flash:latest | 106829 | 64652 |
| qwen3-coder-30b:latest | 176 | 208 |
| ministral3-14b:latest | 53864 | 40427 |
| cybertiel-35b:latest | 97054 | 68927 |
| qwen3-8b:latest | 49038 | 65404 |

Additional qwen3-8b Gateway smoke 33195 ms. Do not rank speed from these single observations: warm/cold start, cache and reasoning tokens are uncontrolled.

## Local timeout

Optional AI_GATEWAY_LOCAL_TIMEOUT_MS in ai-secrets.local.json, string decimal milliseconds, default 300000, range 120000–600000. Both local Gateway timer and local adapter transport use it. Cloud direct/proxy and Worker remain 120000, discovery remains 15000. Existing secrets are not overwritten. Restart local server after edit. Invalid value fails startup.

## Synthetic benchmark v1

The fixed six cases cover signed contrast, confidence interval/non-rejection, simple access-control policy, bounded reachability, exact fact export and unsupported causal/evidence claims. Strict exact keys/types and expected values. No experiment result, file or arbitrary prompt accepted. Gate for preliminary role candidates: >=2 repetitions, full planned coverage, all transport and format checks, correct B01/B02/B04/B06, and correct role-specific cases. This is intentionally small, not a validated qualification exam. No weighted speed score, no automatic model assignment. HTTP trials are explicitly marked PUBLIC synthetic and cannot establish LOCAL_ONLY eligibility.

Preflight, no requests:
```powershell
node gui/server/aiLocalBenchmark.mjs --plan openwebui-local qwen3-coder-30b:latest --repeat 2
```
Live only with operator-verified local models, AI_GATEWAY_LIVE_CHECK=true, configured exact allowlist/attestation. HTTP requires additional explicit flag (key travels unencrypted; use trusted isolated LAN, revocable key; no research results):
```powershell
node gui/server/aiLocalBenchmark.mjs --run openwebui-local qwen3-coder-30b:latest --repeat 2 --allow-http-synthetic
node gui/server/aiLocalBenchmark.mjs --run ollama-local qwen3:1.7b --repeat 2
```
TLS Open WebUI omits --allow-http-synthetic. Per trial one catalog reservation plus generation reservation, sequential with fresh catalog and no automatic retry/fallback. --all intentionally explicit; 8 models × 6 cases × 2 repetitions = 96 trials, up to 192 calls and 196608 reserved output tokens at 2048 per trial. Default global 50 calls will stop early. Run individual models across days or deliberately raise local quota (e.g. 220 calls and 450560 output tokens, with available capacity); no quota reset or bypass. Stop on quota/auth/payment/forbidden and on SIGINT, checkpoint JSONL after each trial. JSON summary and append-only journal in ignored results/. Report hash checks file integrity. No raw generated text, prompt or provider secret in rows. Model order rotates across repetitions. Median measures successful transport latency. Warm-up, caching and throughput are outside the current protocol.

## Plan

LOC-01/03: real operator smoke confirmed on Open WebUI. LOC-02: timeout validation and local benchmark scope isolation. LOC-04: TLS and server-side local placement review pending. LOC-05: existing local catalog. LOC-06: synthetic benchmark and checkpoint recovery available. LOC-07: partial benchmark observations, deeper E1–E6 evaluation pending. LOC-08 / AI-16.1–16.2: role taxonomy, preliminary candidate gates and evidence registry. Reviewed assignments, coordinator, critic reconciliation and persistent scientific jobs remain open.

## Local diagnostics

`node gui/server/aiLocalDiagnose.mjs` makes only explicit read-only local catalog requests, no quota reservation or model generation. It reports configuration conflicts, missing model IDs, attestation, transport and local-only eligibility separately, and does not probe any cloud reserve. The command does not print IP addresses, API keys or secrets. Plain HTTP catalog still transmits the key to the server; use only the trusted LAN or TLS. It is not a proof of inference or model placement. Benchmark stops on timeout/network failure as well as policy and quota errors, since backend cancellation is not independently established.

## Resume interrupted benchmark

`--resume` takes a paired JSON report and JSONL journal with a summary record. It checks canonical SHA-256, reconstructed plan, suite, trial prefix, journal equality, summary, timeout, transport category and Gateway version. Resume after verifying that the backend is idle. A timeout does not prove cancellation. By default it keeps the previous failed trial and runs the remaining trials. Explicit `--retry-stopped` replaces only the terminal failed transport observation in the scoring set and records that attempt in provenance. Child reports have a fresh UUID and reference the parent hash. The same model IDs, repeat count, output limit, suite, client timeout and transport are required. The coverage section distinguishes planned, attempted, received, correctly formatted and exact answers. The original `passRate` is measured against the plan.

Example (substitute original report path; companion .jsonl must be adjacent):

```powershell
node gui/server/aiLocalBenchmark.mjs --resume .\results\ai-benchmark-UUID.json --allow-http-synthetic
```

Optional explicit --retry-stopped only after reviewing the previous failure and verifying server idle. Do not change timeout or transport for the resumed series. Use a fresh series for protocol changes. Resume writes new report/journal; original untouched. Current operator observations: Qwen3.8 27B 12/12 individual; Qwen Coder 10/12 (B04 twice incorrect), Gemma 11/12; shared series 23/96 attempts with terminal timeout, Ollama unavailable. No real data sent or local-only authorization established by HTTP. These are preliminary synthetic results.

If the process crashed before producing a usable JSON report, recover a new pair offline:

```powershell
node gui/server/aiLocalBenchmark.mjs --recover .\results\ai-benchmark-UUID.jsonl
```

The command validates the protocol and ordered trial prefix, copies complete newline-terminated records and ignores an unterminated tail. It records the source journal hash and any original declared report hash, which cannot be verified without the original JSON. The new pair can be used with `--resume` if trials remain. A generation whose row was never committed may be submitted again after verifying the backend is idle. If a resumed child crashed while copying inherited trials, resume from its parent pair.

## Model competence registry

```powershell
node gui/server/aiRoleRegistry.mjs .\results\ai-benchmark-UUID.json
```

Pass one or more JSON reports with their matching JSONL files alongside them. The command works offline and verifies each pair before emitting a versioned registry keyed by connection and model. Each passport records the protocol, report hash, per-case results, coverage, observed transport and preliminary role candidates for each series. Parent and resumed reports remain separate observations because they overlap. Role assignment requires manual review. Synthetic observations alone grant neither scientific qualification nor permission to process `LOCAL_ONLY` data.

## Explicit offline role plan (AI-16.2)

After a complete benchmark, choose model IDs manually for all five roles from that single report. The CLI verifies the report and matching journal through the competence registry and rejects any model not preliminarily eligible for its chosen role. It requires the critic to have a distinct model ID from all four other LLM roles. Reusing an ID for other roles is allowed; different IDs do not prove independent weights. Example with fictional IDs:

```powershell
node gui/server/aiRolePlan.mjs .\results\ai-benchmark-UUID.json analyst=example:a statistician=example:a domain-expert=example:c critic=example:b editor=example:a
```

The result is a hash-bound candidate role plan with per-role evidence and a proposed deterministic stage dependency graph. This is offline only; it performs no inference, does not persist assignments automatically and does not authorize any actual research processing. HTTP benchmark data may support preliminary role planning, but never LOCAL_ONLY eligibility. Future coordinator must rebuild/verify the source evidence, revalidate live transport, model identity and policy and apply independent scientific validation. Multi-connection assignments and execution remain open.
