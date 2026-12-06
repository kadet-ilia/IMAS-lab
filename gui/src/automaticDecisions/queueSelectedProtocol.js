// Prespecified before any new selected-confirmation trajectory.
export const SELECTED_PROTOCOL={
  "schema": "queue-p2-selected-confirm-1",
  "source": "c1f57021c7c0708dc289eaceb4389b934aec1db3",
  "root": 202612151,
  "diagnosticRoot": 202612152,
  "reps": 2048,
  "alpha": 0.025,
  "limits": {
    "coverage": 0.25,
    "failureAll": 0.15,
    "endFN": 0.25,
    "endFP": 0.2,
    "slaSuccess": 0.85,
    "lossIncludingDrain": 2.5
  },
  "stress": [
    "nominal",
    "compound"
  ],
  "family": 72,
  "selected": [
    {
      "load": 0.6,
      "sla": 0.25,
      "policy": "ABR-permanent/deadline"
    },
    {
      "load": 0.6,
      "sla": 0.6,
      "policy": "ABR-reserve/fixed-0.95"
    },
    {
      "load": 1,
      "sla": 0.25,
      "policy": "ABR-permanent/deadline"
    },
    {
      "load": 1,
      "sla": 0.6,
      "policy": "ABR-reserve/deadline"
    },
    {
      "load": 1.4,
      "sla": 0.25,
      "policy": "ABR-permanent/deadline"
    },
    {
      "load": 1.4,
      "sla": 0.6,
      "policy": "ABR-permanent/deadline"
    }
  ],
  "scope": "fresh_fixed_selected_only_no_reselection"
};
