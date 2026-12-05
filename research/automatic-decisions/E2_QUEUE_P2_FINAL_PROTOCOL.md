# E2.8 — P2 complete research protocol and acceptance matrix

## Scope and reproducibility
This protocol supplements E2_QUEUE_P2_PROTOCOL.md. It is an experiment on synthetic models, not operational approval. Fixed seeds: P2a exploratory 20261205, P2a confirmation 202612061, main P2b/c 202612051, reserve gain negative control 202612071, active hysteresis 202612081. One independent replication block is the inference unit; within a block common random numbers are shared across policies/cells. None of the counts of requests or policy outcomes is an iid sample size.

- P2a exploratory: 27 cells × 24 replicates, 648 runs; 1,098,519 measured arrivals. P2a confirmation: 5 cells × 64, 320 runs; 612,432 arrivals. Confirmatory four contrasts, α=.05, one-sided Hoeffding; approximate Bonferroni Student separately. 4/4 approximate positive, 0/4 distribution-free positive.
- Main coupled experiment: 16 cells (nominal incoming load .7/1.3 relative to permanent 12/h, operator outages absent/present, compound observation/source quality strong/weak, SLA .25/.6h); 12 pilot and 64 independent confirmation blocks; 1,216 cell/block units, 9 policies, 10,944 trajectories, 674,928 measured outcomes; 34,570 resource bookings including warmup. Outage rates .8/h, repair 5/h; MMPP symmetric phases .4λ and 1.6λ with q=2/h. All timestamps in hours.
- Tandem: four cells, 64 replicates, 256 runs, 122,514 measured arrivals. Two FCFS stations, total capacities 3 and 3, service rates 8/h and 4/h; routing probability .35/.85, λ=.7×6 or 1.3×6. Loss at downstream handoff, no upstream blocking; first-stage non-routed completion is not an IMAS correctness claim.
- Reserve negative control: Q_on=1..4 × gain .75/1.5/3, 12 candidates; 2,304 pilot and 2,048 confirmation trajectories, 259,952 outcomes. Gain is inactive in the deadline branch (both price and routing call deadlineOperatorPrice); all gain levels identical in the pilot, no benefit from changing it in confirmation. This is a structural identifiability control, not an active 2D optimization.
- Active hysteresis: all 10 pairs 1≤Q_on≤4, 0≤Q_off<Q_on; gain fixed 1.5, 1,920 pilot and 2,048 confirmation trajectories, 237,344 outcomes. Pilot selects Q1-O0; baseline Q3-O0; confirmation both 16/16 empirical, neither strict certified. Selection: empirical all-cell feasibility first, then minimum worst mean full loss, then deterministic candidate ID. When no empirical candidate exists, selection is diagnostic only. No global optimum claim.

## Mathematical results
For infinite MMPP/M/s with independent symmetric modulator J, intensities λ0=.4λ, λ1=1.6λ and q01=q10=q>0, V(n,i)=n²+a_i n, a0=0, a1=1.2λ/q. For n≥s the generator equals -2(sμ-λ)n + (λ_i-sμ)a_i+λ_i+sμ. Thus for λ<sμ a finite threshold exists with negative drift in both phases. Conversely positive recurrence at λ≥sμ contradicts stationary flow balance because the irreducible chain assigns positive probability to fewer than s jobs. This argument assumes positive rates and independent environment/exponential service. It does not establish stability of the complete nonlinear IMAS, finite rejection system, MMPP/G/s or controlled POMDP. Standard Foster–Lyapunov reference, not new theorem. Implemented phase-corrected generator and tests.
Tandem reference: solve πQ=0, π1=1 via uniformization; independent Python rational elimination. The stationary total loss is P(N1=K1)+μ1 r P(N1>0,N2=K2)/λ. Success throughput is μ1(1−r)P(N1>0)+μ2 P(N2>0). Exact rational reference independent of simulation; finite window cohort vs calendar outputs separated.

## Statistical decision rules
Main six bounds × 16 cells × 9 policies = 864 one-sided constraints at family α=.025; h=sqrt(log(864/.025)/(2*64)). Loss range uses conservative per-run cap including finite SLA-bounded drainage. Metrics are run-level ratios; no pooling across jobs. For undefined empty runs/classes the theoretical variable can be pessimistically extended to the unfavorable endpoint of its bounded range; implemented inference withholds the certificate on missing/invalid observations, never fills a favorable value. Four primary paired hypotheses form separate family α=.025; each difference is bounded [-1,1]. Approximate two-sided Bonferroni Student intervals are diagnostics; only positive one-sided simultaneous Hoeffding lower bound is strict support. Other factorial effects are descriptive pointwise. Hard deadlines imply failureAll and 1−slaSuccess coincide in this model; two gates are redundant but retained for semantic compatibility. No continuous-domain robust claim from 16 points, no proof of infeasibility from lack of certification. Safety gate audits observed admissibility only.
References: Hoeffding, W. (1963). Probability Inequalities for Sums of Bounded Random Variables, JASA 58(301), 13–30, DOI 10.1080/01621459.1963.10500830. Classical queueing and Foster–Lyapunov results are mathematical reference material, not IMAS novelty.

## Scientific acceptance matrix
| Item | Implementation / executed evidence | Remaining scientific boundary |
|---|---|---|
| P2.01 | finite M/M/s/K and infinite M/M/s reference, Python replay | no field calibration |
| P2.02 | three equal-mean service laws | only tested family |
| P2.03 | Poisson, peak, MMPP and independent confirmation | no measured real incident process |
| P2.04 | infinite M/M/s and MMPP/M/s drift | not full IMAS Lyapunov theorem |
| P2.05 | observed priority vs FCFS, threat and benign outcomes | strict effect unresolved |
| P2.06 | fixed vs load feedback, independent M6 gate | strict effect unresolved |
| P2.07 | outage/repair experiment, interruptions and capacity | synthetic exponential faults |
| P2.08 | active hysteresis grid and independent confirmation; inactive gain negative control | no global optimum/strict certificate |
| P2.09 | independent paired SLA experiment | 4/4 approximate effects, 0/4 strict |
| P2.10 | finite 16-scenario robust constraints | 1/9 empirical robust, 0/9 strict |
| P2.11 | POMDP price/feedback/deadline and shared resource audits | local lookahead heuristic |
| P2.12 | tandem finite FCFS, CTMC and independent replay | simplified routing |
| P2.13 | independent Python heap replay (P2a 648+320, network 256); coupled outcome/resource audits | no independent complete POMDP scheduler |
| P2.14 | archived numerical campaigns and raw replay CLI | CI artifacts pending |
| P2.15 | formal acceptance criteria and report | full ESM regression, browser, full file-based independent verifier and field validation not yet accepted |

## Executed independent Python controls
Independent Python scheduler used preplanned FCFS completion heaps rather than the production event calendar. Reproduced 648 P2a runs and 256 tandem runs with 1,098,519 and 122,514 arrivals; 81 aggregate P2a comparisons max abs difference 2.220446049250313e-15, 16 network/reference aggregate comparisons max abs difference 1.6431300764452317e-13. Independently regenerated 320 confirmation runs (612,432 arrivals), four contrast means max abs difference 2.220446049250313e-15. All main coupled and reserve policy outcomes audited in isolated JS from the actual source: 19,264 trajectories, 1,172,224 event outcomes, 108,377 resource bookings including warmup. Audit checks identity, chronology, M6 gate, class denominators, SLA, loss decomposition, token/slot/request accounting. This does not substitute for independently implementing POMDP scheduling. Full file-based Python verifier for all raw logs is prepared, not yet executed in this session.

## Reproduction and acceptance
```sh
node --test tests/js/automaticDecisions/queueResults.test.mjs tests/js/automaticDecisions/queueAnalytics.test.mjs tests/js/automaticDecisions/queueP2.test.mjs tests/js/automaticDecisions/queueFullP2.test.mjs
node gui/scripts/e2-queue-p2-campaign.mjs e2-queue-p2a 24
node gui/scripts/e2-queue-full-p2-campaign.mjs e2-queue-p2bc
python research/automatic-decisions/reference/queue_p2_reference.py e2-queue-p2a
python research/automatic-decisions/reference/queue_full_p2_reference.py e2-queue-p2a e2-queue-p2bc
```
The P2 workflow stores raw gzip ledgers and summaries as artifacts. The full scientific acceptance has separate gates: complete plans, balance and independent replay/audit, ESM regression, browser + exports, statistical claims only when their predefined tests support them. Negative statistical results do not invalidate an otherwise correctly implemented experiment. No production security certification. P0/P1/P2 workflow status must be checked at actual branch head; pending is not passed.
