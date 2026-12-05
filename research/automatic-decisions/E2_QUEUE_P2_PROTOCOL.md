# E2.8 P2a: first scientific tranche
Protocol queue-p2a-2. This is a queue-only control, not a new IMAS safety model.
- Total capacity K=s+Kq; finite FCFS, no deadline or abandonment. Same operator mean service, three laws with SCV 0,1,2.125.
- Nominal offered rho = 0.6, 0.9, 1.15; three arrival laws: Poisson, piecewise-Poisson peak (mean matched over measured window), symmetric stationary two-state MMPP (rates 0.4λ and 1.6λ, switch intensity 2/h). The 40h warmup of the peak case uses nominal λ. Realized intensities fluctuate. For peak and MMPP do not use Erlang stationary comparison.
- Frozen campaign: s=3, μ=4/h, Kq=8, H=200h, warmup=40h, seed=20261205, 24 independent replications per configuration (648). Pair service laws by arrival path and common service uniforms. 27 cells and 126 exploratory metric contrasts; Student pointwise CIs, not simultaneous confirmation.
- Primary outputs: blocking, calendar completions/h, L, Lq, utilization, W/Wq among accepted jobs. Finite-horizon calendar and cohort accounting distinguished. Independent reconstruction of system/queue areas and boundary count conservation. All admitted jobs drain. Comparison with finite stationary M/M/s/K only for Poisson/exponential cells; any discrepancies are reported, not deleted.
- Foster–Lyapunov reference V(n)=n² for infinite M/M/s, not a stability proof for the finite simulation or the coupled IMAS.
- P2.01–04 initiated; P2.13 independent Python analytical reference/verification, P2.14 reproducible exploratory campaign. Still open: P2.05–12 (priority threat effects, coupled automation, failures and reserve, SLA confirmation, joint robust domain, joint information/staff, network queues), P2.15 final scientific acceptance. P0/P1 CI must pass before claims of accepted implementation.
Run: node gui/scripts/e2-queue-p2-campaign.mjs e2-queue-p2a 24; python research/automatic-decisions/reference/queue_p2_reference.py e2-queue-p2a.

## Update: P2b/c and independent confirmation
The earlier open-work list is historical. The subsequent fixed factorial P2b/c, network, independent P2a confirmation and reserve studies are described in E2_QUEUE_P2_FINAL_PROTOCOL.md. Full CI is an acceptance gate, not implied by an isolated experiment.
