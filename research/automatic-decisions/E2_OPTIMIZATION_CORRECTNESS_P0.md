# E2.6 — OPT-P0: correctness and interpretation

Base: 61216b02c20321cbf9f0ad2d42bca3791b32dd98. The historical P2 full report remains frozen; this is a software revision, not a new experimental result.

| Item | Implementation / acceptance |
|---|---|
| OPT-P0.1 | Distinguish model-bound admission, independent confirmation and optimality. No operational approval. |
| OPT-P0.2 | Optimistic preflight (before search), realized class counts and necessary total/class sample sizes. Negative controls still run; never infer actual infeasibility from certificate failure. |
| OPT-P0.3 | Separate empirical validation/test metrics, upper/lower bounds and requirements in the result. Conditional FN/FP use actual class counts; invalid evidence fails closed. |
| OPT-P0.4 | Canonical methodCatalog labels/IDs in P2; M10 excluded, no local ordinal renumbering. |
| OPT-P0.5 | Distinguish finite objective from unknown true risk; negative exact-reference gap beyond numerical tolerance throws. |
| OPT-P0.6 | Null remains missing; no artificial zero objective/radius, empty records safe. |
| OPT-P0.7 | Missing calibration/validation classes, missing model predicates, certificate unattainability, exact-library or approximate-archive absence, incomplete/invalid repeats distinguished. Missing planned policy blocks final P0 recommendation. |
| OPT-P0.8 | Tightened independent arithmetic checker and campaign merger; full scientific acceptance remains OPEN until full Node/Python CI evidence is available and reviewed. |

Preflight uses planned K and alpha, actual validation size n, fixed prior and class-wise TV epsilon. For each non-vacuous condition, necessary n >= ceil(log(4K/alpha)/(2 margin^2)), with positive margin. FN margin = FN_max-epsilon; FP analogous; coverage margin = 1-gamma_req-epsilon; risk margin = R_req/Lmax-epsilon. Empty class requires evidence even for a vacuous FN/FP bound. Necessary total is max(n_FN+n_FP,n_coverage,n_risk). Queue coverage in preflight uses largest allowed staff, an optimistic necessary condition; cost lower bound uses minimum physical prefix and staff. Actual class composition can make a preflight-passing experiment fail. A diagnostic does not change policy selection or budgets and does not skip the frozen negative control. For P0 static searches only the complete planned set of units and methods may emit a final candidate; computed partial rows are diagnostic.

Run from repository root:

```sh
node --test tests/js/automaticDecisions/optimizationP0.test.mjs tests/js/automaticDecisions/optimizationP2.test.mjs tests/js/automaticDecisions/optimizationAnalytics.test.mjs tests/js/automaticDecisions/structureOptimization.test.mjs tests/js/automaticDecisions/designOptimization.test.mjs tests/js/automaticDecisions/extendedStudies.test.mjs
node tests/reference/run-optimization-p2.mjs full 0 8 p2-0
python tests/reference/check-optimization-p2.py p2-0.ndjson
```
Repeat shards [8,16), ..., [56,64), then merge with tests/reference/merge-optimization-p2.mjs. Full reference recomputes arithmetic from saved histograms, not independent trained policy reconstruction or field validation. No test outcome may reselect the frozen rule.

## Verification evidence for the implementation

- 12 isolated V8 checks passed (changed mathematical/summary functions; dependency stubs only for unused functions or the partition budget in preflight smoke checks).
- 9 integration assertions passed on the actual 17 JS modules from 5ab1dc261d7cf5f0a839eced732f85babea899f5 with an ESM compatibility loader and a stub for performance.now only. Exact and approximate searches, strict negative control, technical gate, paired reference gap, test-size independence. Timing was not measured; this is not native Node test acceptance.
- Frozen compact archive audit: 9933 assertions, 320 units, 1120 runs, 1600 unique block seeds; no discrepancies in checked aggregates. 560/560 loose admissions, 0/560 strict admissions, 560 independent-test admission statuses, 0 positive lower gain bounds. Reproducible script: `node tests/reference/audit-optimization-p2-compact.mjs`. Its checks do not replace the primary-histogram arithmetic reference.
- Original source 16d3ad7f4980cf6d32ae3d3211fcb0d9fa6a37fa remains unchanged. Full independent arithmetic acceptance and browser/native Node regression remain open. Local git clone was unavailable (DNS); GitHub Actions for the revised branch were registered but not completed at the time of this revision.
- The settings preflight uses the same draft normalization/validation as the experiment launch (configFor); negative controls remain executable. Invalid repeat records are excluded from the result view as well as from aggregate statistics.
