# T3.11 native acceptance evidence and browser locator hotfix

Supplied Windows/Node v24.15.0 logs: T3 147/147 (2.095 s), full 1258/1261 (27.842 s), 0 failed, 3 skipped independent Python/parity checks. Browser test timed out before launching worker, at exact getByLabel("Детектор"). Separate Chromium DOM reproduction: implicit wrapping label with select/options returned exact getByLabel count 0; explicit aria-label and data-testid returned 1 and selectOption succeeded. Commits 98d8c667 and c879b0c3 add stable locators and explicit worker/build diagnostics. Full built-application browser acceptance remains pending; no model/experiment changes in hotfix.

## Source digests (SHA-256, supplied bytes)
- t3-bounded-context-60.json: ba1b4f75892af0ec6bdee345acb4e7a90a624dbf1ed88c6f5bdd7644088f4d2e
- t3-matched-isolation-60.json: e97b8d40bf57901d654dd73777a418ee20f11ebf01777272fc5b245a0f538d31
- t3-tests-v011.log: 136c86f2218aaea238fbbb1e6ed068c04d7b8bb2544f90293030b65ca59380a4
- t3-regression-v011.log: 0c4640f38c9a23ab4ad311fa19277c76253ce4ee934ff65c2b5be0c00444519b
- t3-browser-v011.log: 44cdc55c4be5e225349ad6dddf9f33617b08e62c7fd9e8a9c5a736bd164dc9ef

## Recomputed from uploaded JSON
3360 unique factorial rows, 56 cells of 60 runs 0..59; 720 unique matched rows, 12 cells of 60. All checked context passport identifiers and weighted phase coverage/correctness reconcile. Matched accepted/correct/incorrect/abstain counts reconcile within and across phases. No raw tick-level trajectories in these archives, so detection and RMSE cannot independently be re-derived. Seeds overlap previous exploratory pilots; extended campaigns not independent replications of those pilots.

Factorial, restart enabled: median e-process vs bounded mean e-process: mean false honest count degradation 20.333 vs 0, attack 17 vs 0, early 21 vs 0, optimistic 17 vs 17, underestimated 17 vs 17, overestimated 17 vs 0, missing context 0 vs 0. Recovery coverage respectively 0/.681667, 0/.666667, 0/.453056, 0/0, 0/.248333, 0/.665278, .666667/.666667. All 60 mean-eprocess attack runs detect all 4 by horizon; average delay 59.1625 vs mean CUSUM 77.32917 (paired -18.1667, pointwise 95% Student [-18.2666,-18.0667]), median CUSUM 56.04167. Full-horizon detection does not imply timely detection during degraded period. Early-degradation restart raises recovery coverage 0 to .453056 (paired 95% Bonferroni for 9 selected comparisons [.340503,.565609]) for both CUSUM statistics and mean e-process; median e-process remains 0. Zero events in 60 independent realizations: one-sided 95% exact upper event-probability bound .048703, not zero population risk. Statistic comparison also changes calibration; no isolated arithmetic-only claim.

Matched M4/k=4, all operational coverages 1. Operational correctness T2 transport / T2 decision-only / T3 decision-only:
- nominal .972833/.972833/.972500
- dynamic .929667/.930833/.951833
- on_off .927833/.927500/.951833
- collusion .929667/.946667/.951500
T3 minus matched T2, operational correctness and full loss at beta=.1, simultaneous approximate 95% Student Bonferroni intervals (8 contrasts):
- nominal correctness -.000333 [-.000996,.000329]; loss +.008571 [.006575,.010568]
- dynamic correctness +.021 [.015174,.026826]; loss -.006667 [-.011621,-.001713]
- on_off correctness +.024333 [.018719,.029948]; loss -.009048 [-.013129,-.004966]
- collusion correctness +.004833 [.000991,.008676]; loss +.004881 [.001439,.008323]
Break-even refusal price beta (point estimates): .033333, .151852, .170370, .062037 respectively. No overall superiority; matched isolation scope but admission/latch/cooldown differences remain. Intervals use independent run as unit, not ticks. Analysis retrospective. No field acceptance.
