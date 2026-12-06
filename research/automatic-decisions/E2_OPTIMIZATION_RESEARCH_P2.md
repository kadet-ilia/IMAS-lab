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
