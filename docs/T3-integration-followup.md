# T3 integration follow-up: availability audit
Base 263e78bdc770191f5f1418245df2def2d54c354a already contains a separate T3 simulation entry point, journal and pilot. No legacy engine changes in this follow-up.
The stored six-run pilot shows 60% T3 decision coverage versus 100% T2; unconditional correctness is lower for T3 in every scenario. Conditional RMSE alone cannot establish superiority.
Added scripts/t3-comparison.mjs: paired seeds, four scenarios, T1/T2 controls, T3 default/overlap/legacy qualification, full/partial M5. Reports correct/incorrect/abstain partition, conditional RMSE and number of defined RMSEs, exploratory unadjusted normal paired intervals. The script has not been executed end-to-end in this environment because the connector dependency retrieval exceeded its tool-call limit. Run natively before interpreting any results. The alternative overlapping schedule is a sensitivity arm, not an accepted optimization.
Analytical deterministic qualification diagnostics (constant q=.92, 21 agents, 100 ticks, qualification risk .025, zero drift; not E1 decision coverage):
```json
[
  {
    "window": 30,
    "stride": 5,
    "checkpoints": 15,
    "delta": 0.00007936507936507937,
    "radius": 0.3966831668754374,
    "lower": 0.5233168331245626,
    "feasible": false,
    "first": null,
    "eligible": 0
  },
  {
    "window": 30,
    "stride": 10,
    "checkpoints": 8,
    "delta": 0.00014880952380952382,
    "radius": 0.3832502105569588,
    "lower": 0.5367497894430413,
    "feasible": false,
    "first": null,
    "eligible": 0
  },
  {
    "window": 30,
    "stride": 20,
    "checkpoints": 4,
    "delta": 0.00029761904761904765,
    "radius": 0.36786991027076515,
    "lower": 0.5521300897292349,
    "feasible": false,
    "first": null,
    "eligible": 0
  },
  {
    "window": 30,
    "stride": 40,
    "checkpoints": 2,
    "delta": 0.0005952380952380953,
    "radius": 0.35181787600019476,
    "lower": 0.5681821239998053,
    "feasible": false,
    "first": null,
    "eligible": 0
  },
  {
    "window": 40,
    "stride": 5,
    "checkpoints": 13,
    "delta": 0.00009157509157509158,
    "radius": 0.3409243180182901,
    "lower": 0.57907568198171,
    "feasible": false,
    "first": null,
    "eligible": 0
  },
  {
    "window": 40,
    "stride": 10,
    "checkpoints": 7,
    "delta": 0.00017006802721088437,
    "radius": 0.3293803280573362,
    "lower": 0.5906196719426638,
    "feasible": false,
    "first": null,
    "eligible": 0
  },
  {
    "window": 40,
    "stride": 20,
    "checkpoints": 4,
    "delta": 0.00029761904761904765,
    "radius": 0.3185846875823846,
    "lower": 0.6014153124176154,
    "feasible": true,
    "first": 40,
    "eligible": 61
  },
  {
    "window": 40,
    "stride": 40,
    "checkpoints": 2,
    "delta": 0.0005952380952380953,
    "radius": 0.3046832181216522,
    "lower": 0.6153167818783478,
    "feasible": true,
    "first": 40,
    "eligible": 61
  },
  {
    "window": 50,
    "stride": 5,
    "checkpoints": 11,
    "delta": 0.00010822510822510823,
    "radius": 0.30218036277421684,
    "lower": 0.6178196372257831,
    "feasible": true,
    "first": 50,
    "eligible": 51
  },
  {
    "window": 50,
    "stride": 10,
    "checkpoints": 6,
    "delta": 0.0001984126984126984,
    "radius": 0.29197878965886226,
    "lower": 0.6280212103411378,
    "feasible": true,
    "first": 50,
    "eligible": 51
  },
  {
    "window": 50,
    "stride": 20,
    "checkpoints": 3,
    "delta": 0.0003968253968253968,
    "radius": 0.2798573597478807,
    "lower": 0.6401426402521193,
    "feasible": true,
    "first": 50,
    "eligible": 51
  },
  {
    "window": 50,
    "stride": 40,
    "checkpoints": 2,
    "delta": 0.0005952380952380953,
    "radius": 0.27251695492936406,
    "lower": 0.6474830450706359,
    "feasible": true,
    "first": 50,
    "eligible": 51
  },
  {
    "window": 60,
    "stride": 5,
    "checkpoints": 9,
    "delta": 0.00013227513227513228,
    "radius": 0.2728037522526278,
    "lower": 0.6471962477473723,
    "feasible": true,
    "first": 60,
    "eligible": 41
  },
  {
    "window": 60,
    "stride": 10,
    "checkpoints": 5,
    "delta": 0.0002380952380952381,
    "radius": 0.26367340600749917,
    "lower": 0.6563265939925009,
    "feasible": true,
    "first": 60,
    "eligible": 41
  },
  {
    "window": 60,
    "stride": 20,
    "checkpoints": 3,
    "delta": 0.0003968253968253968,
    "radius": 0.25547364802958755,
    "lower": 0.6645263519704125,
    "feasible": true,
    "first": 60,
    "eligible": 41
  },
  {
    "window": 60,
    "stride": 40,
    "checkpoints": 2,
    "delta": 0.0005952380952380953,
    "radius": 0.24877280586238562,
    "lower": 0.6712271941376144,
    "feasible": true,
    "first": 60,
    "eligible": 41
  }
]
```
Remaining blockers: protected durable journal adapter, calibrated quality components, fair risk calibration, native regression and full campaign. The current journal is an injected storage/authentication contract, not production persistence. No UI integration or claim of T3 superiority.
