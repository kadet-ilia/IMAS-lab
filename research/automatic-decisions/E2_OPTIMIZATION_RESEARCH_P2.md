# OPT-P2: extension of scientific research
Base: e6ada6480d0ae632243ec7b95feeffd749f81278. Opt-in in joint P2 settings. The historical finite-prefix P2 campaign and its saved results remain unchanged.

| Plan | Implementation and scope |
|---|---|
| OPT-P2.1 | All physical subsets and constrained partitions for N<=6; deterministic prespecified bounded library for 7–12 (not exhaustive). Common finite reference includes prefix alternatives and original M6. |
| OPT-P2.2 | New graph-ranked, local-walk and evolutionary proposal protocols. Exactly Q actual discovery fits and M6 evaluations on identical train/check blocks. Final validation uses the common reference cache. Not equal CPU or historical NSGA-II. |
| OPT-P2.3 | Separate independent nominal and shifted full-audit calibration, same validation/test; fixed-design refit and reoptimized design. Shifted masks alone do not affect full-audit calibration. |
| OPT-P2.4 | One-sided normalized additive distance to the original four-objective front among certified candidates. Not a statistical equivalence test or reselection. |
| OPT-P2.5 | Frozen 16-context factorial protocol with disjoint development and confirmation phases, modal method chosen on development only, ties abstain. Pilot 4 contexts x 2 phases x 2 repetitions; full 16 x 2 x 5. No universal method claim. |
| OPT-P2.6 | Discounted stationary request horizon, model-valued losses and explicit per-request operation costs. |
| OPT-P2.7 | Added/removed physical identities, changed co-membership pairs on common agents, staff changes, one-time costs and conservative lower NPV/payback. Existing capital sunk; no salvage credit. |
| OPT-P2.8 | Joint economic ranking only among statistically admitted structure/method/staff designs; M/M/s waiting gate unchanged; no full SLA or end-to-end expert risk. |
| OPT-P2.9 | Frozen-rule external holdout evaluator and JSON input contract; independent field data not supplied. Attestations are not verified provenance. No field acceptance. |

Seven disjoint block seeds per repeat: discovery, nominal calibration, independent nominal calibration, shifted full-audit calibration, validation, nominal test, compound stress. Discovery divided into train/check. K=3 P M covers three calibration variants, P physical partitions and M methods; staff does not change policy histogram. Validation alpha=alpha/(2 reps); independent test allocation alpha/(2 reps*16), split between bound and paired gain. No test-based reselection. Original baseline staff prescribed before computation. Risk bounds and gain intervals use existing P2 arithmetic; economic lower gain includes conservative 2 Lmax epsilon adjustment. NPV lower uses bounded paired loss difference and assumes a stationary law and stable economic coefficients over the request horizon. No positive lower NPV means no demonstrated profitability.

Run:
```sh
node --test tests/js/automaticDecisions/optimizationResearch.test.mjs
node tests/reference/run-optimization-research.mjs pilot optimization-research-pilot.json
node tests/reference/run-optimization-research.mjs full optimization-research-full.json
```
Full independent scientific acceptance, native browser validation, real-field data remain open.

## Evidence and external contract
The external holdout requires explicit agentIds A1…AN in physical order, disjoint IDs relative to declared training IDs, compatible frozen prior/loss values, and explicit iid/fixed-prior attestations before bounds. No queue or operational admission is inferred from external metrics. Economic joint confirmation requires both validation admission and independent test admission as well as a positive lower NPV. CI runs a Python standard-library independent arithmetic audit on exported selected-rule validation and test histograms, queue probabilities, paired intervals, reconstruction counts and economic values. This does not independently reconstruct fitted actions or verify the full front from primary data. Browser scenario added; not yet executed.


## Experimental evidence (V8)

Pilot: [optimization-research-pilot-v8.json](optimization-research-pilot-v8.json), source 3d1162715176b1b9aff56f81daff390e35cd9b74, 16 units, 112 streams, 12768 rule and 25536 project evaluations, 576 discovery fits, 2274 independent JS arithmetic comparisons. 7 regression scenarios executed on 18 actual modules (import/assertion adapter; performance.now stub). Three additional external-contract controls passed. Four positive and twelve zero prefix contrasts; mean 0.005578125. No positive lower paired gain or NPV.

Full factorial: [summary](optimization-research-full-v8-summary.json), source 1bae101eef4f75fe1a203a45da0ddbc302217fcd, shards [0](optimization-research-full-v8-0.json), [4](optimization-research-full-v8-4.json), [8](optimization-research-full-v8-8.json), [12](optimization-research-full-v8-12.json). All 160 planned units; 1120 distinct data-block seeds; 127680 validation rule and 255360 project evaluations; 5760 actual discovery fits. All 160 model-bound admissions confirmed on independent synthetic tests. Prefix contrast: 42 positive, 118 equal, mean 0.0058953125; the subset library contains the prefix library, so nonnegative finite-objective difference is structural, not proof of true-risk superiority. 149 positive point gains, mean 0.1296770833, zero positive lower paired gain bounds. Selected M11=106, M3=30, M4=24; no universal preference. Thirteen development contexts had unique modal methods; 45/65 independent confirmation outcomes matched those modal choices; three contexts abstained. This measures selection repeatability, not prospective superiority of a fixed method. Nominal refit: same project 38/160, same method 87/160, fixed project admitted 148/160. Shifted full audits: 35/160, 87/160, 147/160 respectively; reoptimization 159/160. These contrasts are descriptive. Equal-work mean finite gaps graph/local/evolutionary 0.0154890625/0.011353125/0.0094515625, recall 0.3663908883/0.4546413701/0.3772936961. Point NPV positive 145/160, mean 124.7179167 model units; positive lower NPV 0/160. Queue contexts (80 units): economic choice 2 staff in 59, 3 staff in 21. No operational claim.

Full series 22866 independent JS numerical comparisons passed using separate arithmetic on selected-rule histograms and paired/NPV formulas. Full raw compact selected-rule proofs saved; Python standard-library independent reference added to archive CI. Native Node/browser and Python acceptance pending, field validation not performed. P0/P1 historical acceptance remains separate. Current settings show a separate preflight using K=3 P M and actual class ceilings; no change to the computed selection or historical files.
