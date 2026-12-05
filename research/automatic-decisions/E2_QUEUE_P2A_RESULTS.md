# E2.8 P2a — exploratory frozen campaign
Source commit ad649bdfa8fcea36bad1621e68ae925c431fa32b. Executed directly from the repository JavaScript source in an isolated JS runtime (not the full Node/React integration). The earlier pilot was superseded because its peak mean was matched over the full horizon rather than the measured window. The present plan matches expected input intensity over the measurement window. Raw full records are reproducible via the campaign script; this snapshot stores summary results, not the full raw event journal.

## Results
- 648 completed scenario realizations (24 independent replicates per cell); 1098519 measured arrivals counted across scenarios, not independent samples for inference. Common random numbers are shared across service-law alternatives.
- 21/21 pointwise 95% Student intervals contain the finite stationary analytic reference. This is diagnostic, not proof of equivalence or simultaneous confidence.
- Maximum absolute accounting residuals: {"calendarResidual":0,"queueResidual":3.2684965844964606e-14,"systemResidual":4.263256414560601e-14,"occupationResidual":6.88338275267597e-14,"probabilityResidual":2.220446049250313e-16}.
- The comparison of input laws is exploratory. The finite system remains bounded under offered load above unity by rejecting requests. Smaller queue length may result from higher loss of arrivals; assess jointly with blocking.

| Load | Input | Service | Blocking | Lq | Wq (h) |
|---:|---|---|---:|---:|---:|
| 0.6 | poisson | exponential | 0.00175 | 0.46288 | 0.06471 |
| 0.6 | poisson | deterministic | 0.00017 | 0.28456 | 0.03976 |
| 0.6 | poisson | hyperexponential | 0.00602 | 0.61972 | 0.08705 |
| 0.6 | peak | exponential | 0.03109 | 1.16020 | 0.16718 |
| 0.6 | peak | deterministic | 0.01188 | 0.99992 | 0.14103 |
| 0.6 | peak | hyperexponential | 0.05179 | 1.22678 | 0.18092 |
| 0.6 | mmpp | exponential | 0.01177 | 0.84306 | 0.11618 |
| 0.6 | mmpp | deterministic | 0.00533 | 0.71795 | 0.09804 |
| 0.6 | mmpp | hyperexponential | 0.02385 | 0.91752 | 0.12837 |
| 0.9 | poisson | exponential | 0.04786 | 2.39365 | 0.23331 |
| 0.9 | poisson | deterministic | 0.01798 | 2.05737 | 0.19418 |
| 0.9 | poisson | hyperexponential | 0.07786 | 2.53542 | 0.25564 |
| 0.9 | peak | exponential | 0.19570 | 2.85746 | 0.32987 |
| 0.9 | peak | deterministic | 0.19131 | 3.19931 | 0.36746 |
| 0.9 | peak | hyperexponential | 0.21207 | 2.71064 | 0.31960 |
| 0.9 | mmpp | exponential | 0.10227 | 2.56217 | 0.26513 |
| 0.9 | mmpp | deterministic | 0.08248 | 2.64981 | 0.26804 |
| 0.9 | mmpp | hyperexponential | 0.12694 | 2.61840 | 0.27877 |
| 1.15 | poisson | exponential | 0.16690 | 4.54082 | 0.39535 |
| 1.15 | poisson | deterministic | 0.13997 | 5.17964 | 0.43606 |
| 1.15 | poisson | hyperexponential | 0.19553 | 4.27287 | 0.38470 |
| 1.15 | peak | exponential | 0.31633 | 3.56720 | 0.37720 |
| 1.15 | peak | deterministic | 0.31472 | 3.67715 | 0.38773 |
| 1.15 | peak | hyperexponential | 0.32603 | 3.51641 | 0.37704 |
| 1.15 | mmpp | exponential | 0.21505 | 3.94321 | 0.36503 |
| 1.15 | mmpp | deterministic | 0.19925 | 4.10576 | 0.37214 |
| 1.15 | mmpp | hyperexponential | 0.23756 | 3.83057 | 0.36557 |

The pointwise intervals and pair contrasts are in E2_QUEUE_P2A_RESULTS.json. An independent local Python rational-arithmetic calculation reproduced blocking, Lq and throughput for all three stationary load cases (exact balance λ(1−pK)=μE[B]); absolute differences for blocking/Lq below 1e-12. The complete file-based Python verifier of all raw records and full CI acceptance have not yet been executed in this session. No operational claims.
