# T3.14 — risk-budgeted bank of fixed observation rosters and heterogeneous delivery audit

Base: eb60769dce496239b0d876fddbbecc9f436c7864 (T3.13).
Research path only, not operational authorization.

## T3.13 operator acceptance
All seven supplied files read and SHA-256 computed over original bytes:
- t3-tests-v013.log e9bfe458cc129002951120a3dc98c9c7b59a8b2b98f9dd46c6dbbcf5e9abf9cc
- t3-regression-v013.log fc13cefd0a8ded839dc0b29283d0198cf2918133f6043162d616d8cdfd65ed8f
- t3-browser-v013.log c33788e8bc9bc0f22126d840176160d5f81f1f5c6cf90a66679e69aa897e9ffd
- t3-hybrid-roster-audit-60.json a569a629f2883e8bca8872582439878c27db1e5760cae85325784d42f92f8564
- t3-hybrid-roster-60.json 093d0a2dc00a784aa3b3dce44a41aff142aae49314d9a068ac67f2f2c0f0890f
- t3-network-scale-v013.json 2518aa1d9214eec1ce22d92d4109a775350ba908aca6d2338df4ffbf06468289
- t3-delivery-audit-10000.json 0c978e617667058eb27e35758bf50d3aecdcc04604b2d20bc9afb5b43d77953f

178/178 native specialized tests, 1289/1292 full regression, no failures, three skips. Browser smoke pass. Logs do not independently authenticate the tested commit. Both E1 archives complete: 1260 + 18 unique rows, expected cell/run membership, seed/version/group fault bound/roster size/patience and weighted phase metrics verified. Recomputed coverage and beta=.1 expected loss agree with submitted audit across 21 cells. No raw target-tick trajectories in T3.13 archive. Expanded campaign extends pilot seed, not independent replication.
Coverage global/local/fixed hybrid65 at loss0 .39375/.738854/.612083; loss.1 .355521/0/.155312; loss.2 .131146/0/.008229. Local minus global at loss0 +.345104, approximate simultaneous 95% Student Bonferroni interval [.28864,.40157] across 18 contrasts; hybrid65 minus global at loss.1 -.200208 [-.21318,-.18724]. No false quarantine in all 1260 runs; local mean detection .983333 at .1 and .916667 at .2 (not universal detection). Global has smallest observed beta=.1 loss in all three loss cells (.079271/.090490/.095531), tied with global-p10. Local coverage gain does not imply smaller loss.
Scale n50/100/160: global coverage .28/.25/.23, hybrid65 .233333/.29/.323333; all detect, zero false quarantine; 3 repeats each, wide uncertainty. Operator mean wall ms global 1530.6/6834.7/19614.8, hybrid 1104.9/5155.2/14095.9, same submitted campaign, not an independent hardware benchmark.
60,000 delivery audit runs: 15/10000 independent null alarms (.15%), 0/10000 common loss; one-sided 95% exact binomial upper .230878%/.029953% per cell (not simultaneous). Balanced selective 10000/10000, rare high 2563/10000, audit dropout 7257/10000. Heterogeneous non-comparable null violation 10000/10000 alarms (9997 premature). Delay conditional on detection. No field transfer.

## Mathematical design
Bank of K=3 in E1 (kernel supports 1..8), fixed per-target identity rosters, global f unchanged, each m>2f, equal allocation alpha_k=alpha/K. Each constituent has own detector, sequential certificate, memory and finite episode budget. All constituents advance on the same stream even if not selected; no reset, transfer or risk restoration. A union bound over all allocated conditional statistical failures is <=sum alpha_k=alpha; no independence across contours required. The underlying guarantees concern respective running predictable means and conditional detector nulls, not an unconditional probability of compromise, instantaneous trust or operational safety. Selection among eligible contours uses delivered fraction, then lower bound, then fixed order. Result at tick t used only at t+1. Any quarantine latch vetoes all candidates; no recovery in bank. Pure trusted verifiers required; synthetic use only. Partial constituent exception poisons bank and returns no result; no durable atomic multi-contour journal. First constituent legacy diagnostic fields are not an aggregate; full member configuration in rosterBank passport. Switches counts changes including null transitions, not only direct switches.
Dynamic topology generator: 3 distinct balanced partition vectors (up to label complement), random regime chosen every 20 ticks during partition, third vector not used to construct bank. All arms share topology and keyed exogenous streams, no regime ID sent to policy. Not arbitrary online creation of rosters; two predeclared hybrid rosters and one global candidate. Candidate library itself is synthetic prior knowledge. Bank does not reduce generator network traffic. Legacy fixed route retains version t3-e1-0.13.0; bank t3-e1-bank-0.14.0.

Heterogeneous audit: predeclared bound d_t in [0,1] on conditional mean of oriented delivery contrast X_t=D_high-D_low (zero for quality ties). Null E[X_t|past]<=d_t gives E[(1-X_t)/2|past]>=(1-d_t)/2. Existing affine e-process valid conditional on this predictable bound; missing audit X=-1, d=1 uninformative. Schedule accepts [a,b] (d=0) or [a,b,d]; up to 32 distinct active bounds. Conditional bound not identifiable from marginal delivery alone; channel-specific calibration and transfer assumptions require independent evidence. Diagnostic budget separate; cannot authorize or quarantine, not a proof of malicious intent.

## Executed experiments
- docs/t3-dynamic-roster-pilot.json: 36 E1 runs, seed20270106, 3 paired repeats per loss x 4 arms, N21 f4 horizon160 partition41..120. Coverage global/global-third/fixed-hybrid/bank:
  loss0 .26875/.233333/.333333/.341667;
  loss.1 .233333/.202083/.147917/.21875;
  loss.2 .13125/.1125/.002083/.1125.
  All detection=1, no false quarantine. Bank beta=.1 loss .090833/.094792/.092917 vs global .083542/.093333/.091042. Third-budget comparator isolates some allocation penalty, not all interactions. First pilot predated distinct-domain check and v2 trace; observed distinct regime indices, not accepted by final v2 auditor.
- docs/t3-dynamic-roster-replication.json: 36 E1 runs, fresh seed20270108, distinct partition generator, full passports, v1 trace. Coverage global/global-third/fixed-hybrid/bank:
  loss0 .26875/.233333/.229167/.260417;
  loss.1 .23125/.2/.164583/.216667;
  loss.2 .135417/.114583/0/.114583.
  All detection=1, no false quarantine. Bank beta=.1 loss .088542/.08875/.096875 vs global .081458/.085208/.094792. Reproduced run results when archive creation was retried; count unique design runs once. No formal independent confirmation (only 3 repeats per cell; pilot).
- docs/t3-dynamic-roster-v2-smoke.json: 12 E1 runs seed20270109, one per cell, full v2 trace with class counts and passports. Recomputed all 12 by final auditor, no candidate certified; docs/t3-dynamic-roster-v2-audit.json. Two additional four-arm checks used seed20270108 subset (not independent or added to 84 distinct design executions). Across two pilot designs and v2 smoke 84 distinct E1 executions, not a statistical acceptance campaign.
- docs/t3-heterogeneous-audit-1000.json: 6 synthetic cases x1000 paired streams x2 detectors=12000 detector executions. Null moderate unadjusted/adjusted 97.7%/0.5%, strong 100%/0%; adjusted moderate/strong shift 100%/100%, conditional mean delay19.618/62.351; strong shift with 10% audit dropout adjusted1.2%, delay94.417; underdeclared bound adjusted100% alarms. Lower power and invalid bound limitations explicit. Seed20270107.

## Audit and prospective design
dynamicRosterAudit.js requires v2 trace, complete paired run plan, actual class admission/quarantine counts, monotone quarantine, detected count after tick50, phase outcomes, risk passports and causal selection counters. It recomputes coverage, wrong decision, miss and false quarantine event metrics; no tick-level pseudoreplication. Does not authenticate original raw measurements or rebuild individual risk states from summary ledger. One-sided Bernoulli-mgf KL inversion valid for independent bounded run scores: D(m||U)=log(1/delta)/R, delta=alpha/(4*4*3) for complete family. Illustrative gates (not user-confirmed): coverage>=.2, wrong<=.05, false quarantine run probability<=.05, any missed adversary run probability<=.05. Zero-event necessary sample size 134 per cell for complete 3-loss family; not sufficient if failures or coverage constraint. Candidate selection among simultaneous feasible bounds by observed beta=.1 loss; no certification on small samples, no actual infeasibility claim. This is not a held-out final optimizer. Explicit seed argument enables prospective independent confirmation once candidate and requirements frozen.

## Verification and limits
28 test functions passed adapted strict JS (4 bank, 4 legacy delivery, 3 heterogeneity, 14 policy, 3 local roster). Actual E1 causal bank integration checked on paired pilot, bank workbench positive/negative controls and fixed/global smoke passed, 7 final v2 archive mutations rejected (missing, duplicate, chronology, risk, regime, detection and quarantine), bounded KL enumeration over seven Bernoulli parameters at n20 max undercoverage .011253 (<.05). 11 new native test functions added; expected 189 specialized tests. Adapted V8 loader imports actual source but omits unrelated E1 modules; not native node --test. Direct git clone DNS failed. New browser smoke and full regression not executed here; T3.13 operator logs not proof of T3.14 acceptance. Native acceptance, field telemetry, independent authority, unforeseen new roster construction, durable bank journal and fully powered independent optimization remain open.
No change to default fixed method. Pilot does not establish bank superiority over global. At .2 losses bank matched global-third coverage, suggesting risk allocation penalty and structural loss; no causal decomposition beyond comparator. No world novelty claim.

## Native commands (PowerShell)
git checkout IMAS_Lab_T3
git pull --ff-only origin IMAS_Lab_T3
$tests = Get-ChildItem tests/js/trustT3*.test.mjs
node --test $tests.FullName 2>&1 | Tee-Object t3-tests-v014.log
npm --prefix gui test 2>&1 | Tee-Object t3-regression-v014.log
npm --prefix gui run build
npm --prefix gui run preview
# second shell, existing IMAS_CHROMIUM_PATH or CHROME_PATH:
node tests/browser/t3-workbench.mjs 2>&1 | Tee-Object t3-browser-v014.log
node scripts/t3-heterogeneous-audit.mjs 10000 | Out-File -Encoding utf8 t3-heterogeneous-audit-10000.json
node scripts/t3-dynamic-roster.mjs 30 21 20270110 | Out-File -Encoding utf8 t3-dynamic-roster-30.json
node scripts/t3-audit-dynamic-roster.mjs t3-dynamic-roster-30.json 0.1 | Out-File -Encoding utf8 t3-dynamic-roster-audit-30.json
# 120000 detector executions; 360 E1 executions; screening not certification.
# 150 repetitions (1800 E1 runs) is a prospective minimum-scale campaign for zero events only; choose after requirements confirmed.
