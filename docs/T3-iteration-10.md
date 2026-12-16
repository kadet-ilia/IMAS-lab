# T3.10 — controlled attribution, context detector and experimental workbench

Base: 8834d541408beb4c04bbc38e9806adcd7d322139. User-provided archives (SHA-256):
- t3-regression.log a7009ef318279111c9629d30373a24ef0d4dcbd6afed499c382cc121ac5c0e2e
- t3-operator-comparison-60.json 4cc87810cee77d7c30eba6f12923d3e8d5c1ed40156d3c03dee32ed29734387b
- t3-scale-100.json b40e4747d65ee2107719cc7f250978d363ff9342f2590897c971266a517175bc
- t3-audit-results.json 8b57c7573be98b78d4c36eb83f0b3d0626250e5ee55676a8fc21f5220dce1b72

## Evidence
Prior native log: 1232 tests, 1229 pass, 0 fail, 3 skipped (Python parity), 14381.6949 ms; no attested commit/environment. Audit hashes match all three earlier archives; its scale is old 40 ticks. New 100-tick scale covers 3821000 evidence, all agents admitted, no quarantine, first decisions 34/37/40/42, mean tick 3.992/16.263/71.687/192.118 ms (21/50/100/160). Full scale criterion met for deterministic nominal workload, not adversarial capacity. Comparison independent Python audit of all 1200 unique rows and 32 contrasts, rates, phases and losses; 60 paired runs, seed 20261225. Operational correctness T2 M4 k2 / T2 M4 k4 / T3 M4 k4 / T3 M5 k4: nominal .976333/.969167/.968333/.969167; dynamic .882333/.925167/.945/.945; on_off .862/.921167/.945167/.9455; collusion .879833/.922833/.944833/.945167. Equal-trim T3 M4 vs T2 M4 effects pp: -.0833/+1.9833/+2.4/+2.2, simultaneous Bonferroni Student intervals (16 operational correctness contrasts): [-.1942,.0276], [1.3597,2.6070], [1.5804,3.2196], [1.5924,2.8076]. M5 incremental effects 0-.083 pp, no statistically established improvement in this family. Not an isolated formula effect: policy, admission and transport isolation differ. Full-loss reductions at beta=.1 against equal-trim T2: nominal -30.83%, dynamic +7.93%, on_off +12.57%, collusion +10.55%; beta break-even .02778/.13796/.16296/.15185. Do not equate lack of significance with equivalence.

## New changes
- Optional changepoint e-process, fixed ratio mixture and uniform start weights. Predictable baseline b must lower-bound observed conditional mean under null. Missing factor one only with valid observed-process condition; no reset of budget; replaces rather than adds detector. No unconditional security claim.
- Scalar paired study 1000 runs/cell x 7 x 2, actual detector functions; mean delays 60.642->50.866, 63.974->52.921, 63.108->51.331. Optimistic profile stress: false alarms .009 CUSUM vs .695 e-process. New detector not default.
- Group median diagnostic under independent honest threshold indicators and fixed groups. At n=21,f=4, noise sigma=.02, threshold .95, lower bounds .945308/.471657/.000626 for generator .92/.65/.25. These are conservative lower bounds, not exact group means or field calibration. The degraded profile cannot be justified by this bound; independent Bernoulli worst-case median is near zero. Need new observable/statistical contract before approval.
- Optional exogenous T3 E1 context schedule separates generator and asserted profile; no changes to legacy T1/T2 computation path. Workbench isolated tab + Worker, explicit design bound, M4/M5 metrics, curves and JSON export, no AI/legacy cache integration. Browser build and interaction tests pending.
- Durable SQLite store with HMAC-SHA256, revision CAS, mandatory independently protected external anchor. No encryption or key provisioning; external anchor is an adapter contract, not implemented. Crash between external anchor advancement and database commit blocks recovery fail-closed. No production authorization. Journal still stores whole replay snapshots.
- 49 selected test functions passed adapted strict V8; 3 context schedule tests and 6 workbench smoke runs passed using actual T3 entry point and dependencies (unrelated legacy study imports omitted, Date.now clock). 4 real Node v22.16.0 SQLite tests passed, local module Git blob 52c84a134eb380ca17c3509412022f9f55eacbd0 equals committed blob; independent anchor simulated in memory. Additional native workbench tests added but not executed. Full regression/build/browser and new native context campaign pending.
- Six 7-agent smoke runs: no context stress, all three detectors coverage .885714, correct .7, zero false honest quarantine. Context stress, coverage .178571, correct .142857 for all; false quarantine fixed 6, contextual CUSUM 0, e-process 4. All detected one adversary. Single run per cell, not a population estimate; confirms risk of treating individual Bernoulli quality as group median baseline.

## Next verification
node --test tests/js/trustT3*.test.mjs
npm --prefix gui test
npm --prefix gui run build
npm --prefix gui run verify
node scripts/t3-context-eprocess.mjs 10000
node scripts/t3-context-e1.mjs 60
node scripts/t3-operator-comparison.mjs 60 20261228 40 0.1
Native context results and browser verification remain necessary; do not activate contextual e-process by default. Need calibrated actual group statistic, stress on missingness/partitions, external anchor deployment and fault injection, UI acceptance, and matched T2/T3 isolation semantics before generalizing attribution.
