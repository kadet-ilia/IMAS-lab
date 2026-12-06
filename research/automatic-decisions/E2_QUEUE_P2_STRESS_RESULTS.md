# P2f — separate operator and source factors
3072 units, 6144 policy trajectories, 365760 measured outcomes, 34517 bookings, 96 cell-policy groups, 120 contrasts. 64 independent blocks; 1152 independent arithmetic group checks. [Protocol](E2_QUEUE_P2_STRESS_PROTOCOL.md), [summary](E2_QUEUE_P2_STRESS_RESULTS.json), [compact archives](stress-p2). 
| Contrast | Policy | Δ SLA, p.p. | Δ timely correct, p.p. | Δ full loss |
|---|---|---:|---:|---:|
| outage: none→independent | ABR-permanent/deadline | -0.932 | -0.921 | 0.03143 |
| outage: none→independent | ABR-reserve/deadline | -1.156 | -1.101 | 0.03915 |
| outage: independent→common | ABR-permanent/deadline | -1.164 | -1.115 | 0.04542 |
| outage: independent→common | ABR-reserve/deadline | -0.889 | -0.877 | 0.03466 |
| quality: strong→weak | ABR-permanent/deadline | -5.813 | -11.947 | 0.50992 |
| quality: strong→weak | ABR-reserve/deadline | -7.215 | -13.596 | 0.56122 |
| price: 0.035→0.105 | ABR-permanent/deadline | -0.032 | -0.013 | 0.00657 |
| price: 0.035→0.105 | ABR-reserve/deadline | -0.043 | -0.004 | 0.00795 |
| resource: normal→limited | ABR-permanent/deadline | -0.233 | -0.216 | 0.01419 |
| resource: normal→limited | ABR-reserve/deadline | -0.306 | -0.240 | 0.01525 |
Largest observed degradation among the chosen levels is weak information quality; common outages with unchanged marginals reduce SLA versus independent failures. Price and source scarcity also alter query counts and cost. No strict nonzero contrast among the 30 Hoeffding intervals; Student intervals approximate, loss effects descriptive. No transfer of P2e bounds or claim of universal causation. 
