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
TLS Open WebUI omits --allow-http-synthetic. Per trial one catalog reservation plus generation reservation, sequential with fresh catalog and no automatic retry/fallback. --all intentionally explicit; 8 models × 6 cases × 2 repetitions = 96 trials, up to 192 calls and 196608 reserved output tokens at 2048 per trial. Default global 50 calls will stop early. Run individual models across days or deliberately raise local quota (e.g. 220 calls and 450560 output tokens, with available capacity); no quota reset or bypass. Stop on quota/auth/payment/forbidden and on SIGINT, checkpoint JSONL after each trial. JSON summary and append-only journal in ignored results/. No resume yet. Report hash is integrity only. No raw generated text, prompt or provider secret in rows. Model order rotates across repetitions; no cold/warm instrumentation or throughput benchmarking yet. Median is successful transport latency, not tokens/sec.

## Plan

LOC-01/03: real operator smoke confirmed on Open WebUI. LOC-02: timeout validation and local benchmark scope isolation; general diagnostics still partial. LOC-04: TLS and server-side local placement review pending. LOC-05: existing local catalog. LOC-06: deterministic synthetic benchmark CLI implemented; live execution pending. LOC-07: deeper E1–E6 evaluation pending. LOC-08 / AI-16.1: initial role taxonomy and candidate gates; full role registry, assignment UI, coordination, critic reconciliation and persistent jobs pending.

## Local diagnostics

`node gui/server/aiLocalDiagnose.mjs` makes only explicit read-only local catalog requests, no quota reservation or model generation. It reports configuration conflicts, missing model IDs, attestation, transport and local-only eligibility separately, and does not probe any cloud reserve. The command does not print IP addresses, API keys or secrets. Plain HTTP catalog still transmits the key to the server; use only the trusted LAN or TLS. It is not a proof of inference or model placement. Benchmark stops on timeout/network failure as well as policy and quota errors, since backend cancellation is not independently established.

## Resume interrupted benchmark

A complete paired JSON report and JSONL journal (including summary record) are required. No replay of completed trials. Check canonical SHA-256, exact reconstructed plan, suite, original row prefix, journal equality, summary, timeout, transport category and Gateway version. Explicit resume only after operator verifies backend idle; timeout does not prove cancellation. No automatic retry. By default keep the previous failed trial as an observation and run remaining trials; optional --retry-stopped replaces only the terminal failed transport observation in the scoring set, while preserving it in provenance and leaving the parent files unchanged. Never retries a completed malformed or incorrect answer. Child report gets fresh UUID and references parent hash; restart requires same model IDs, repeat, token limit, suite, timeout and transport, though actual backend revisions/loads are not independently verified. Do not merge unrelated runs. JSONL-only crash recovery not supported. New coverage section distinguishes attempted/received/format/exact/planned denominators; old passRate retains its original definition. No qualification gate relaxed.

Example (substitute original report path; companion .jsonl must be adjacent):

```powershell
node gui/server/aiLocalBenchmark.mjs --resume .\results\ai-benchmark-UUID.json --allow-http-synthetic
```

Optional explicit --retry-stopped only after reviewing the previous failure and verifying server idle. Do not change timeout or transport for the resumed series. Use a fresh series for protocol changes. Resume writes new report/journal; original untouched. Current operator observations: Qwen3.8 27B 12/12 individual; Qwen Coder 10/12 (B04 twice incorrect), Gemma 11/12; shared series 23/96 attempts with terminal timeout, Ollama unavailable. No real data sent or local-only authorization established by HTTP. These are preliminary synthetic results.
