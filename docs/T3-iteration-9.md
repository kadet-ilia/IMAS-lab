# T3.9 — evidence audit and numerical optimization

Base: 73078c88798977c4504e7f59c2f8e468cc434653. Core 0.1.2, sequential and policy 0.9.0. No T1/T2 engine changes.

## User-supplied evidence (not rerun here)
SHA-256 of exact input bytes:
- t3-comparison-60.json: 6522f2e65d4f48973e3252808b8ae0fbb23182d236705c5f9b4ea85db6af88b1
- t3-context-validation-100000.json: 4e6f7119429e7ed00e99238501051233132ea1b4c31ffe11cda6f3073e3a8679
- t3-scale-results.json: ab4f908ee943a1763f8b5b4f90f8e48af7c74c504e2a44ad84cb5974cde0482c

Comparison: 2400 arm-level records, 40 groups, 60 runs per scenario, 140 ticks including 40 warmup. Python independent recalculation checked unique IDs, phase counts, rates, paired attack durations, loss and all 40 summary means. Sequential T3/full M5 operational coverage 1 in all four scenarios. Correctness deltas versus T2 (percentage points): nominal -0.7667, dynamic +6.15, on_off +7.8167, collusion +5.95. Individual paired Student intervals respectively [-1.0244,-.5089], [5.7017,6.5983], [7.3190,8.3143], [5.4195,6.4805]. Full loss beta=.1 T2/T3: .024524/.040119, .095/.061190, .106905/.061190, .094405/.062024. Break-even beta for T3 in attack scenarios .362963/.455556/.351852. Full M5 trims 4, T2 M4 trims 2; no isolated trust-model superiority claim. Partial M5 has no full-trim guarantee. Uploaded archives lack cryptographically attested source commit and execution environment. Context validation 100000 trials per scenario, 2.1M detector executions (700000 paired inputs), calibration sample sizes unchanged. Calibrated correct-context detection .99975, missing .91678, pessimistic .93990; zero detections by tick 100. Optimistic context false alarm .00181. Degraded profile not holdout-supported; marginal calibration is not conditional calibration.

## New changes and executed verification
Immutable validated-config reuse and cached canonical keys, precomputed lambda*sum and expm1(lambda), unchanged inversion iterations. 3840 bit-identical scalar evaluations, 600 JSON-equal controller ticks across 3 qualification modes x 2 detectors. Two alternating 10-tick timing samples at 21/50/100 agents: mean before 14.75/75.3/312.3 ms, after 10.7/50.2/221.05 ms; adapted V8, not native benchmark. Replay tracking stages only new IDs and rejects reentrant advance; 100 replay/duplicate trace ticks matched previous revision. Seen-set storage still grows with unique events; no durable antirollback claim. 160-agent dense 45-tick run: 1144800 evidence, first collective decision tick42, all 160 admitted, zero quarantine. Not full 100-tick scale acceptance. 73 test functions across 10 selected suites executed in adapted strict JS isolate, zero failures; context archive audit also exercised on generated 100-run/cell sample plus 3 tamper mutations. Full native Node suite not run; direct Git DNS unavailable; full dependency retrieval exceeded tool-call limit. Evidence audit validates arithmetic, not authenticity. CLI accepts all three archives and prints hashes; BOM tolerated. Native CLI on user files not executed here, independent Python checks were executed.

## Acceptance and next work
User evidence supports 60-run paired comparison and nominal operational availability for the archived configuration, subject to provenance; does not establish native regression for current revision. Scale default horizon now 100 with explicit CLI argument. New operator comparison uses seed 20261225 and contrasts T2 M4 k2/k4, T3 M4 k4, T3 M5 k4; native full campaign pending. No UI, protected persistence, native contextual generator or production conditional baseline delivered. Do not select context mode or partial trimming as defaults based on archived gains.

Commands:
node scripts/t3-audit.mjs t3-comparison-60.json t3-scale-results.json t3-context-validation-100000.json
node scripts/t3-scale.mjs 100
node scripts/t3-operator-comparison.mjs 60 20261225 40 0.1
npm --prefix gui test
