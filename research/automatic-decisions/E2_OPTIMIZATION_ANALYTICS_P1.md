# OPT-P1 — analytical panel and visualization

Base: 63a51bada022eb7003d89aab0eeb450b27d2591a. Read-only analytics. No changes to calibration, objective, P0/P2 selection, confidence allocation or frozen campaign records. P0 independent scientific acceptance still pending.

| Item | Implementation |
|---|---|
| P1.1 | Shared design passport, actual physical membership if recorded, otherwise group sizes only. |
| P1.2 | Baseline M6 vs frozen choice on independent test, signed differences; no fabricated baseline cost or certificate. |
| P1.3 | Four selectable projections of original P2 front; original P0 front preserved, selected point and inspected point distinct. |
| P1.4 | N × B P2 architecture map across evaluated partitions, filters on already admitted candidates; static grid N/B-size map SVG. |
| P1.5 | Repeat series, descriptive distributions, price/utility support; no missing-to-zero conversion. |
| P1.6 | Conditional selection frequencies and pair agreement, Pareto inclusion frequency per completed repeat. |
| P1.7 | Signed normalized constraint margins including effective queue coverage and waiting tail. |
| P1.8 | Single CMI matrix with switchable group outlines, separate physical group schemes; no fabricated P2 CMI. |
| P1.9 | Large tables, search archives and passports moved into expandable diagnostics. |
| P1.10 | SVG export of visible scientific charts (current page/view) and JSON of analytical data. |

Quantiles use linear interpolation of order statistics (type 7). The box displays quartiles, median and observed extrema, not confidence intervals. Frequencies are descriptive with explicit denominators. A cell optimum is not a new selected policy, does not certify unexplored partitions and uses the frozen validation bounds. The cost chart uses model costs only. SVG exports the currently visible view, not hidden tabs/pages; JSON retains full series data. No comparison across different environmental scenarios is pooled.

Verification: 5 pure-function regression scenarios executed in V8 with assertion adapter, no Node browser/build claim. Native regression and scientific acceptance require GitHub Actions or local Node. Run `node --test tests/js/automaticDecisions/optimizationView.test.mjs`, then `cd gui; npm test; npm run build; npm run verify`.

## Follow-up

Shared SVG Pareto view preserves original membership, separate selected and inspected markers, axis names and legend in the exported document. Per-repeat intervals, cost decomposition and search-quality graphics added. Fixed static configurations report per-calibration distributions, not invented repeat winners; structural agreement keys use physical partition, not local numeric IDs. Test confirmation denominators count actual evaluated statuses. 7 analytical regression scenarios passed in V8. Browser assertions added for CMI toggle, architecture map, series tab and series JSON; native browser run remains pending.

## Consolidation and compact-archive cross-check

P0/P2 now share the Pareto SVG component. Added structural/validation comparison separate from independent test comparison; a P2 queue baseline is explicitly a same-staff conditional comparison only if that candidate exists. Missing values are not reconstructed. Frequency aggregation uses a Map (linear accumulation). 9 V8 regression scenarios passed, including a 30 × 6000 front stress control. Descriptive series results independently cross-checked against the historical compact archive for 224 configuration × algorithm contexts, 1120 runs, 560 admissions, 560 confirmations, 540 positive point estimates, 0 positive lower bounds, 0 perfectly stable design contexts and 24 perfectly stable method contexts. This is an analytical aggregation check, not rerunning experiments or a primary-data audit. No UI build claim.
