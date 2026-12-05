# E2 robustness — ROB-P0 scientific-methodological contract

Baseline: 38dc52561a5cf9e4ce9470ba4d162bea47a6e443.
This revision changes the reporting and validation contract, not the decision rules or the previous numerical evidence.

| Item | Implementation |
|---|---|
| ROB-P0.1 | Shared criterion catalog, probability denominators and cost/request; P2 displays probabilities in percent; raw export preserves units and precision. |
| ROB-P0.2 | Distinct observed-replicate and simultaneous-mean statuses in P2; neither is a per-policy guarantee. |
| ROB-P0.3 | Incomplete aggregate certificate scope is unknown; witnessed out-of-scope conditions remain not applicable. |
| ROB-P0.4 | Separate discrete eta prefix and fixed-policy known-law TV brackets; P2 additionally reports gap and separate mean-based grid prefix. No continuous guarantee between grid nodes. |
| ROB-P0.5 | Signed conservative reserves and limiting criterion for complete ledgers. Loss scale is max(b,f,d,c), probabilities scale 1. Negative reserve means not established, not necessarily violated. |
| ROB-P0.6 | Descriptive Pareto comparison within policy mode; no operational ranking and no equal-CPU or equal-information claim for specialized dependence variants. Matched coverage is retrospective test-law diagnostic only. |
| ROB-P0.7 | Duplicate and off-plan records rejected, partial plans permitted, undefined conditional measures never treated as zero. |
| ROB-P0.8 | M10 kept as known-law reference, excluded from radius comparison and candidate ranking; no simultaneous certificate. |

Statistical intervals are for a fixed declared plan, not for individual future calibrations. TV bounds are for a known synthetic law, fixed prior and fixed policy. No new empirical performance claim is made. Prior and policy changes invalidate that interpretation. The existing scientific CI runs legacy tests, new methodology tests and independent Python reference checks.

Acceptance: run node --test tests/js/automaticDecisions/robustnessP*.test.mjs and the e2-robustness-p2 workflow; browser review remains separate.
