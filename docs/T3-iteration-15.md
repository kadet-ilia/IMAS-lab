# T3.15 — Predictable adaptive observer roster and independent delivery calibration

Base bd2b52f9a6a460ff6caa3a0c3ed2084b591bf8e1 (T3.14). Research only.

## Incoming evidence and acceptance scope
The supplied filenames contain v010, but the specialized log actually contains all 189 tests expected in T3.14 (189 pass, 0 fail, 0 skipped); full regression 1303 tests, 1300 pass, 0 fail, 3 skipped. No authenticated commit identity in logs. No new T3.14 browser log or dynamic-roster-30 / heterogeneous-audit-10000 campaign archive supplied in this turn. Do not equate older context and operator studies with the missing T3.14 campaigns. No claim of complete T3.14 acceptance.

Original input SHA-256:
- t3-context-e1-60(1).json fb6193dae9e6793f95daed25a97486e5984160142ec832dd0d960a241f1d01ef
- t3-context-eprocess-10000(1).json 5303e8d1000fe475ae3fab82092ebf60c6bacf39e3ef792e47f8d45e012eda1d
- t3-operator-confirmation-60(1).json 7e4bcad7eefff00027ed13272c087b5dea9c755359b8f563f9777ac84314ba62
- t3-regression-v010(1).log 32f76bd0b57b63689895eb551be8b61e1597c7507aef5f3e491cb1ec9601ea58
- t3-tests-v010(1).log 405b37f8f99ee42c2f3ddfa11542bd0a9dedc34b84083a79f3ca3ddfdc415953

All five read from original supplied bytes. Context E1 archive 720 unique scenario/method/run combinations, 60 each; aggregate coverage and correctness agree with phase-weighted counts. Scalar archive 14 summary rows, 10000 runs per cell, no per-run evidence to independently reexecute or confirm counts. Operator archive 1200 unique scenario/arm/run combinations, 60 each, verified count mass and beta=.1 loss, recomputed all 32 contrasts and their normal intervals, max discrepancy <1e-15. No raw target-tick observations in these three JSON archives. Context E1 passports explicitly state that conditional group null is not established.

Context E1 fixed/cusum/eprocess coverage:
- degradation .14375/.397604/.14375; mean honest quarantines 21/0/20.35.
- attack .14375/.39375/.14375; honest quarantines 17/0/16.983333; detection all 1.
- missing_context .14375/.39375/.39375; honest quarantines 17/0/0; detection all 1.
- optimistic_context .14375/.14375/.14375; honest quarantines all 17; detection 1/1/0.
Scalar optimistic_20 false signals .0054/.7013 (CUSUM/eprocess) under invalid null; valid correct .0/.0006. Faster scalar e-process under stipulated null cannot establish reliability of E1 median with copied Bernoulli generator probability as baseline. Do not infer e-process invalidity from wrong null.

Operator T3-M5-k4 minus T2-M4-k4 beta=.1 paired loss, full/operational:
nominal +.00797619/0; dynamic -.00869048/-.02333333; on_off -.00702381/-.021; collusion -.00702381/-.021.
Approximate paired Student simultaneous intervals with Bonferroni for these eight contrasts, full/operational:
nominal [.00531745,.01063493]/[-.00067408,.00067408];
dynamic [-.01356497,-.00381598]/[-.02895967,-.01770699];
on_off [-.01315388,-.00089374]/[-.02846682,-.01353318];
collusion [-.01200649,-.00204113]/[-.02662769,-.01537231].
These eight contrasts selected for this analysis, not a prospectively frozen confirmatory family; no universal superiority. Descriptive break-even beta for full horizon .037963/.167593/.154630/.154630. T3 nominal qualification cost persists; operational exact observed mean difference zero is not proof of equivalence.

## Predictable adaptive process
Fixed universe and group binding, fixed size m>2f, fixed global fault bound f. At t, rank registered observers by delivery EWMA through t-1; ties use registered order. Update s_j(t)=rho*s_j(t-1)+(1-rho)*I(verified unique delivery at t), initial .5. Current quality is not used in selection. All verified deliveries are needed for telemetry, including unselected identities. Out-of-roster qualities are excluded from detector and qualification; duplicate, replay and mismatched provenance cannot influence delivery history. No network traffic saving claimed. A single detector and qualification state per target/context are preserved across changes. No certificate copied or risk restored. Missing evidence does not grant eligibility. Global fault bound never attenuated on account of observed delivery.

For selected roster predictable relative to F_{t-1}, and every potentially selected honest group's latent quality having conditional mean >= b_t, upper completion D_t=(sum observed selected q + missing count)/m dominates the complete selected mean pointwise. At most f groups arbitrary, so E[D_t|F_{t-1}] >= (m-f)*b_t/m. Conditional on profile predictability/validity, existing e-process and CUSUM null apply without extra multiplicity over roster alternatives. This is not a guarantee under merely marginal calibration, selected-sample averages or unverified group identities. Qualification uses lower-completed median of selected observations plus current gate, and estimates running conditional mean of that selected stream; it does not estimate a fixed roster's trust or instantaneous conditional mean. Adaptive mode rejects nonzero maxDrift rather than pretending a known drift bound through roster changes. Existing qualification formulas apply with zero subtraction to running mean only. Ordinary modes remain unchanged; adaptive result authorizationGuarantee research_only. Quarantine latch persists. No automatic arbitrary new identity registration or durable authenticated adaptive journal verification performed.

Risk .05 split into qualification .025 and core .025 (core interval/detector halves .0125 each). Increasing number of qualification episodes subdivides its existing budget; no reallocation on switches. Pre-observation selection at t, decision uses preceding eligibility as before. Fresh topology independently generates a new balanced partition each 20 ticks; may repeat by chance, not oracle to selector. Fixed hybrid/bank know only predeclared generator domains, not fresh partition. Synthetic study stipulates honest latent Bernoulli .92 plus clipped zero-mean noise sigma=.02; E absolute noise <=.02, lower bound .9 conditional on stipulated independent generator. Not field calibration.

## Executed paired pilot (seed 20270111)
N21 f4 horizon160, attack51, partition41..120, 3 paired repeats each loss x 5 arms =45 unique arm executions (rerun to persist archive; same seed counted once). Coverage global/fixed hybrid/bank/adaptive rho0/adaptive rho.8:
loss0 .26875/.26875/.2375/.3125/.210417
loss.1 .233333/.195833/.220833/.141667/.141667
loss.2 .133333/.010417/.116667/.008333/.016667
During partition without loss global .0125 vs adaptive-fast .175; total wrong mass .016667 vs .0375; beta=.1 loss .089792 vs .10625. With loss.1 adaptive both no recovery after tick120, beta=.1 loss .09625 vs global .099583; no superiority from low loss due to refusal. With loss.2 global and adaptive-fast beta=.1 loss both .099167 but very different coverage. All detect, no honest quarantines in this small pilot. Adaptive fast changes 360/4581/7570.667 observer slots over target x tick; slow 268.667/2298.333/3499.333. Archive per tick counters, passports and phase metrics, not all signed raw events or identity-level selection replay.
docs/t3-adaptive-roster-pilot.json.

## Recovery factorial pilot (seed 20270113)
N21 f4, adaptive m13 rho.8, loss .1/.2, missing patience 3/10, maxEpisodes 2/4, 3 paired repeats each =24 unique arm executions. All detect; no false quarantine. Recovery coverage after tick120 =0 in all 8 cells. At loss .1 coverage .1375 for 2 episodes vs .13125 for 4, independent of patience in this pilot. At loss .2 .00625 vs .002083. Mean terminal exhausted at .1 and 2 episodes .333 agents, at 4 episodes zero; still no recovery. Terminal waiting varies 1.333..4 at loss .1, 1..4 at loss .2; states waiting/exhausted are diagnostics, not exclusive complete decomposition. Increasing episode count or missing patience alone does not solve structural loss of qualification; not proof of general failure. Added E1 per-tick restart/exhaustion/suspension/episode counters.
docs/t3-adaptive-recovery-pilot.json.

## Independent calibration of delivery contrast
Training independent bounded units X in [-1,1]; missing replaced +1 for upper bound, -1 for lower validation bound. With per-family alpha_cal, delta=alpha_cal/K, upper allowance d=min(1,max(0,mean(X_upper)+sqrt(2 log(1/delta)/n)+transferAllowance)). Hoeffding upper bounds average training population mean, not automatically online conditional mean. To use it in delivery audit, separately justify E[X_t|past]<=mu_cal+transferAllowance for every relevant time. On calibration success and under transfer, union bound <=alpha_cal+alpha_detector. Validation split is diagnostic and never reduces allowance or approves transfer. IDs unique across splits; not a cryptographic provenance service. Calibration/validation same pre-shift population in study; cannot detect later deployment shift.

4 scenarios x1000 paired realizations x3 arms=12000 detector executions. Training/holdout 1000 independent synthetic units each per scenario/realization; PRNG separately seeded from test stream. Risk .005 calibration + .005 detector. Oracle knows synthetic null contrast, diagnostic only.
Stable null: naive 96.6%, oracle .1%, calibrated 0% alarms; calibrated average allowance .402815 vs true .3.
Stable attack: oracle/calibrated 100% post-onset, 0 premature; mean delays 21.54/27.583. Naive 66 premature.
Unmodelled transfer shift .35: calibrated 90.3% alarms under operational benign regime; bound violated all runs, holdout diagnostic cannot see deployment shift. Declared shift .2 and matching allowance: calibrated 0% alarms. All rates descriptive for synthetic experiments; no field claim.
docs/t3-delivery-calibration-1000.json.

## Verification
21 test functions (4 new adaptive, 14 existing policy, 3 local roster) passed in adapted strict V8; 3 new calibration test functions passed; E1 integration invariants checked across 45 pilot records and 24 recovery records; workbench adaptive positive/negative and legacy hybrid/bank smoke passed. Added 9 native test functions (4 adaptive, 1 E1, 3 calibration, 1 workbench), expected specialized 198 if base unchanged. Direct git clone attempted; DNS unavailable. V8 loader executes actual relevant module code with import adaptation, not full Node ESM regression. No browser build/runtime performed here. Actual branch changes committed; not operational approval. No claims of global scientific novelty. Need full independent replication, full native tests and browser acceptance, variable size/target-specific baseline proof, qualified recovery beyond simple patience and episode sweeps, scalability and optimization.

## Native commands (PowerShell)
git checkout IMAS_Lab_T3
git pull --ff-only origin IMAS_Lab_T3
$tests = Get-ChildItem tests/js/trustT3*.test.mjs
node --test $tests.FullName 2>&1 | Tee-Object t3-tests-v015.log
npm --prefix gui test 2>&1 | Tee-Object t3-regression-v015.log
npm --prefix gui run build
npm --prefix gui run preview
# second shell with configured browser
node tests/browser/t3-workbench.mjs 2>&1 | Tee-Object t3-browser-v015.log
node scripts/t3-adaptive-roster.mjs 30 21 20270114 | Out-File -Encoding utf8 t3-adaptive-roster-30.json
node scripts/t3-adaptive-recovery.mjs 30 | Out-File -Encoding utf8 t3-adaptive-recovery-30.json
node scripts/t3-delivery-calibration.mjs 1000 1000 | Out-File -Encoding utf8 t3-delivery-calibration-1000.json
# last two defaults share pilot seed; larger recovery run extends pilot, not independent confirmation.
# calibration is reproducibility replay, not an independent campaign.
