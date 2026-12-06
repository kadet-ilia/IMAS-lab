# P2g — coupled ingress network
2304 trajectories, 135768 original cohort outcomes, 117830 downstream outcomes, 16652 bookings. 36 groups, 26 contrasts, 468 arithmetic checks. Diagnostic direct zero-delay reproduction: 24 trajectories and 1344 events match the original production path. [Protocol](E2_QUEUE_P2_INGRESS_PROTOCOL.md), [summary](E2_QUEUE_P2_INGRESS_RESULTS.json), [compact archives](ingress-p2).
| Ingress | Δ SLA, p.p. | Δ timely correct, p.p. | Δ full loss | Ingress rejection | Ingress timeout |
|---|---:|---:|---:|---:|---:|
| fast | -5.236 | -5.080 | 0.19374 | 4.429% | 0.324% |
| congested | -30.058 | -29.016 | 1.07192 | 19.383% | 9.471% |
All contrasts relative to direct, averaged within common block, n=64. No strict nonzero effect among four simultaneous Hoeffding intervals; Student approximate. Reduced operator escalation under network saturation is not beneficial in isolation because requests are lost upstream. P2e certificates do not extend to P2g. Hidden-state freezing during ingress is an assumption.
