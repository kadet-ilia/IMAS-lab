# T3.13 — fixed local/hybrid observation domains and independent delivery audits

Base f62fa2724047aa4c433a2e4de9c2eddb8b704da5.

## Acceptance of T3.12 (operator evidence)
Five provided files parsed, SHA-256 of original bytes:
- t3-tests-v012.log: 47337c3d6abd743d15882812152dba81d6ff1c62cecf0604fb3593f27354588a
- t3-regression-v012.log: 381cbc0d243810310dd9123cf5351933dbf2c04162795461f2112563b0cc2f55
- t3-browser-v012.log: c33788e8bc9bc0f22126d840176160d5f81f1f5c6cf90a66679e69aa897e9ffd
- t3-sparse-network-60.json: 7fffc46e46fcae5bfa10fd0e3ed5078d1344a18368f7d6ef15d9bda51378ab23
- t3-sparse-detector-10000.json: 5f1c42091a9a4a8e49a2c4c8e33b617382e88bbece28608e3542d5a93f433d4d

164/164 native T3 tests; full 1275/1278, zero failures, three skips. Browser smoke pass. 1800 network records: 30 cells, all run IDs 0..59, no duplicates, version/run passport agreement and weighted phase coverage/correctness reconcile. No raw tick trajectories in archive. 240000 detector executions, 12000000 monotonicity checks, zero reported violations. Attack MCAR delays full/sparse CUSUM 18.3544/29.1937; full/sparse e-process 7.5522/11.3265; all detect; hide-low both sparse detectors 0/10000 detections. In 60 E1 runs per cell, coverage median/complete/sparse e-process: nominal10 .8875/0/.881979; attack0 .8875/.8875/.8875; attack5 .8875/0/.8875; attack10 .8875/0/.881979; attack20 .885625/0/.513646; partition .808542/.39375/.39375. Sparse detects all four by horizon in tested attack cells, zero false honest counts. Paired coverage contrast vs complete at loss20 +.513646, simultaneous approximate 95% Student Bonferroni interval [.468927,.558365] over 12 contrasts; vs median -.371979 [-.416562,-.327396]. Partition vs median -.414792 [-.461566,-.368018]. Campaign extends earlier seeds, not independent replication. Three skipped native tests remain; no field approval.

## Design and conditions
Local roster is fixed for each target, same declared size across targets, no self or duplicate observers; global f retained, m>2f, distinct identity-based provenance required in this mode. Caller must independently validate identity-to-trust-domain mapping and predictable conditional baseline. Selected pairs outside roster are rejected; only roster tracks allocated. Synthetic domains drawn before observations; their future partition is deliberately predeclared, not inferred from actual delivery or adversary labels. Hybrid takes local observers first and fills with fixed remote identities. No dynamic topology adaptation or multiple-roster risk allocation. If all f can concentrate locally, do not scale f down. Sparse lower admission median and upper detector completion unchanged. Lower context baseline b*(m-f)/m; existing margin validation retained. Local roster size can render some degraded baselines inadmissible. Risk budget not increased. Local and hybrid remain optional, global default.

Separate missing revocation patience extends the existing failed-gate streak threshold only when q is null; missing values still contribute zero to sequential bound, no eligibility during suspension, lower-bound failure still revokes, no extra episodes. Quality failures use original patience. This is not a two-clock estimator or an independent missingness risk guarantee.

Independent delivery audit: fixed pre-observation pair schedule, independently authenticated quality and original delivery. For sufficiently differing qualities X=D_high-D_low, ties X=0. Under conditional E[X|past]<=0, Y=(1-X)/2 has mean >=.5; existing downward e-process with independent diagnostic risk. Missing audit contributes X=-1, unscheduled ticks neutral. Assumption of comparable conditional delivery is substantive; heterogeneous channels can yield identical observed selective association without malicious intent. Alarm is diagnostic only, never automatic quarantine/admission. No actual out-of-band audit or PKI deployment. Without such external information MNAR mechanism not identifiable in general.

## Executed new studies
- docs/t3-local-roster-pilot.json: 18 paired E1 executions, seed 20270103, 3 runs/cell, n=21, f=4, partition 41..100, loss 0/.1/.2; global coverage .39375/.352083/.127083; local size9 .7625/0/0. Partition-period coverage without loss .016667/.666667. Initial 18 all-zero runs omitted explicit context schedule; corrected before analysis, earlier negative control in git history. Not counted as positive research executions.
- docs/t3-delivery-audit-1000.json: 6000 synthetic runs (960000 scheduled paired-audit ticks), seed 20270104, n=1000/cell, diagnostic risk .01. Independent and common-loss nulls 0 alarms; balanced selective 1000/1000 delay31.822; rare high-quality 236/1000 delay95.945; 10% audit dropout 707/1000 delay74.512; deliberate heterogeneous non-comparable null violation 1000/1000 premature alarms. Delay conditional on detection, no field inference.
- docs/t3-hybrid-roster-pilot.json: 63 actual E1 executions, seed20270105, 7 arms x 3 losses x 3 runs. Global coverage .39375/.354167/.135417; local .766667/0/0; hybrid11 .7625/.033333/0; hybrid13 .670833/.177083/.00625; hybrid15 .510417/.145833/.108333; hybrid13 missing patience10 .670833/.210417/.00625. At loss .1 hybrid13 expected loss beta=.1 .094792 -> .099792 with patience10, despite coverage gain. Global patience10 same observed coverage as global3. All tested adversaries detected by horizon, no false honest quarantine in these pilots. No significance claimed.
- docs/t3-network-scale-50-100.json and docs/t3-network-scale-160.json: five E1 executions, horizon100, 10% loss, partition41..70, f=20% of n. n50 global/hybrid65 coverage .28/.27, n100 .25/.27, n160 hybrid65 .31, all detect all by horizon, zero false quarantine. n160 global not executed in this environment. One realization/cell, not resource/capacity benchmark. Reported wall_ms uses adapted runtime, not comparable performance evidence.
- Two additional actual E1 executions (n21, loss .1, global/hybrid65) passed auditHybridRosterT3 with full passports; one-run descriptive front global. Total 88 valid new E1 executions plus 6000 independent-audit simulations; initial missing-context negative control excluded.

## Software and acceptance limits
67 selected test functions passed adapted strict JS, including 14 new (local roster3, delivery audit4, hybrid recovery3, hybrid workbench1, archive audit3). An initial harness run omitted a dependency (journal); corrected harness passed all 10 context functions. Actual E1 source path was loaded with unrelated legacy-study imports omitted; not native node --test or full regression. Current browser test extended to hybrid roster, missing patience, availability diagnostic export and legacy return; not executed here. No direct git clone (GitHub DNS unavailable). Native logs apply to T3.12, not T3.13. No GitHub Actions acceptance implied. New defaults keep algorithmic legacy paths; config key/metadata changes require native regression and checkpoint migration consideration. Delivery audit remains separate from UI policy, not external deployment. Audit CLI validates complete paired archive, selected passport/phase invariants, and reports descriptive decision Pareto by size/loss (no cross-scenario pooling or operational approval). Archived pilots contain selected primary metrics, not all original tick-level evidence. Remaining: actual unpredictable topologies and independent channel strata/telemetry, independent confirmation with new seeds, full-scale campaign and browser/native regression, physically independent revision anchor.

## Native commands
node --test tests/js/trustT3*.test.mjs
npm --prefix gui test
npm --prefix gui run build
npm --prefix gui run preview
# second shell with IMAS_CHROMIUM_PATH on Windows:
node tests/browser/t3-workbench.mjs
node scripts/t3-delivery-audit.mjs 10000
node scripts/t3-hybrid-roster.mjs 60 21 160 0,0.1,0.2
node scripts/t3-audit-hybrid-roster.mjs t3-hybrid-roster-60.json 0.1
node scripts/t3-hybrid-roster.mjs 3 50,100,160 100 0.1 global,hybrid65
# 60000 diagnostic runs, 1260 paired-design E1 executions, 18 scale executions.
