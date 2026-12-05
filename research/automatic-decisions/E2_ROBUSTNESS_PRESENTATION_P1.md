# ROB-P1 analytical presentation

Baseline 6aabe8a9f30c7b60755085765e7c785bffbd49c5. Additive view schema robustness-view-2; existing raw result and analytics schemas preserved for archived data. No change to decision rules, calibration or statistical estimators.

| Plan | Implementation |
|---|---|
| P1.1 | Shared deterministic conclusion and selected-point KPIs |
| P1.2 | Five synchronized profiles including FN, FP, Pviol, with thresholds, selected coordinate and complete interval bands |
| P1.3 | Separate eta prefix and TV interval diagram; lower-only estimates never shown as exact intervals |
| P1.4 | Baseline degradation scatter on overview; P2 differences of complete paired cell means |
| P1.5 | Clickable admissibility/criteria maps, distinct oracle and missing states, certificate scope strip and P2 scope map |
| P1.6 | Within-mode Pareto display; P2 paired matched-coverage summaries and factor contrast forest plots |
| P1.7 | P2 overview, comparison, monitor and evidence tabs, synchronized factor slices and case selection |
| P1.8 | Primary records and witness data moved to evidence; raw full export retained; fixed unchanged decision matrix not expanded |
| P1.9 | Deterministic scoped conclusion and selected context JSON; no operational approval |

P2 plots are descriptive except explicitly supplied simultaneous intervals. No interpolation is a guarantee. A negative margin is not proof of failure; an unknown status is not a failure. Matched coverage uses the true test law and is not equal CPU work. Monitor gate changes apply only to the next epoch. Missing intervals remain missing. P2 TV bounds refer to fixed policies at the nominal law, not the selected stress cell.

Run node --test tests/js/automaticDecisions/robustnessP*.test.mjs. Browser and independent numerical acceptance remain required.
