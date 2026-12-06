# ROB-P2 — research extension and acceptance
Baseline 179648ad91c77bc1e754520909370d30519c5daa. This is an additive offline research protocol; no decision rule or existing result schema changed. Research thresholds unchanged.

| Plan | Deliverable |
|---|---|
| P2.1 | Conditional power planning and fixed sample sizes; no adaptive stop |
| P2.2 | Independent 128-calibration pilot and 2048-calibration confirmation, 8 corners drift/cross/MNAR, M3/M6/M9; separate 27-node cross/contamination/biasedMask grid |
| P2.3 | Maximal anchored admissible boxes on finite grid, separate observed and simultaneous-mean statuses, unknown/missing preserved |
| P2.4 | Independent SciPy LP in full observation space, lifted witness and budget validation |
| P2.5 | Graph vs joint calibration: same labelled samples and count, same test law, split graph vs pooled joint, two budgets, chain and quantile laws; simultaneous paired differences |
| P2.6 | Fixed-policy prior interval and class-conditional TV; exact linear extrema, conservative nonlinear bound |
| P2.7 | Strict audit thresholds, 20000 and 200000 labelled observations/class/epoch, delayed gate, admissions/revocations and false-certificate counts |
| P2.8 | External holdout CLI, frozen policy hash, disjoint IDs, class sampling assumptions, independent provenance review; actual field dataset not supplied |
| P2.9 | Regression, independent full-space LP, browser workflow and archived results; acceptance not implied by commit |

The confirmation plan and pilot seeds are declared before any observations; pilot is not used to select confirmation cells. Total alpha .05: .025 for 120 mean intervals, split equally between Hoeffding and bounded KL; .025 for 15 paired third-order contrasts. For normalized true margins at least delta, a sufficient N for simultaneous correct certification with probability at least 1-beta is ceil((sqrt(log(2K/alpha))+sqrt(log(K/beta)))^2/(2 delta^2)); this is conditional, not a claim that the margins hold. Pilot and confirmation are reported separately. Graph comparison uses equal information quantity and identity but not equal CPU; graph fit/discovery/audit are disjoint, joint uses pooled rows. Each procedure receives half alpha; across-replicate contrasts use a separate family of bounded paired differences. Graph superiority is a hypothesis, not a required positive outcome.

For prior interval [lo,hi] and per-class conditional TV radii, fixed actions imply classwise independent linear optimization; R and gamma are affine in prior, endpoints suffice. Joint TV is bounded by |prior-prior0| plus weighted conditional TV (maximum of convex piecewise linear function at interval endpoints). Nonlinear violation uses the existing conservative P0 bound, not an exact optimum. No claim for refitted actions. Full observation LP verifies fixed-prior linear extrema for selected M6 laws, not nonlinear extremum or every calibration.

External data contract: frozen policy JSON with actions and trainingIds, holdout JSON with schema robustness-external-audit-1, source, policySha256 (SHA-256 of exact policy bytes), sampling iid_class_conditional, priorProvenance, frozenBeforeHoldout=true, records [{id,label,observation}]. config JSON with the known independent prior and loss thresholds. Run node tests/reference/run-robustness-external-p2.mjs config.json policy.json holdout.json report.json. Metadata declarations do not establish provenance or IID; an independent reviewer must verify mapping, temporal/group splits, labels, selection, prior, and domain relevance. No actual external dataset was evaluated.

Commands:
- node --test tests/js/automaticDecisions/robustnessP*.test.mjs
- node tests/reference/run-robustness-research-p2.mjs e2-robustness-research-p2.json
- python tests/reference/check-robustness-research-p2.py e2-robustness-research-p2.json

No operational approval or blanket scientific acceptance is returned. Existing browser acceptance remains required.

## Developer evidence from the fixed plan
Actual isolated JavaScript execution of the committed source: pilot 128 x 8, confirmation 2048 x 8, grid 81 units / 432 method-mode cells, graph 288 paired units, prior 108 parameter-policy combinations, strict monitor 48 epochs. See evidence/robustness-research-p2-development.json and evidence/robustness-research-p2-confirmation.json. The 72 graph development units were a subset of the fixed 288-unit plan and are not an additional independent sample. Separate pilot and confirmation seeds. Independent SciPy full-observation LP: three M6 policies, 36 observations, four linear objectives each, TV=.05; objective/lift errors max 3.33e-16 after manual transfer of values to 14 decimal places; witness TV <= .050000000000001. Full script is part of CI; no claim of independent verification of nonlinear violation.

The .05 margin benchmark is not attainable for every criterion: Pviol threshold is .01. The per-metric plan uses min(.05, half of attainable normalized interior room), hence Pviol margin .005. This is a conservative conditional sufficient sample size, not a necessary sample size or a guarantee of actual margins. Exact linear prior-TV extremum beyond the threshold, or an explicit prior-only witness, refutes universal admissibility in the specified region; failure of the conservative nonlinear bound alone remains unknown. Evidence below supersedes the older preliminary prior classification and power benchmark without altering the factorial numerical results.
