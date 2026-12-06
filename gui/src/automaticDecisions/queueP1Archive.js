// Generated from the pinned research reports; not a current experiment. Verified by queueP1Presentation.test.mjs.
export const QUEUE_P1_ARCHIVE={
  "schema": "queue-p1-archive-1",
  "sourceCommit": "e02159240baee33c996e0f3478d0b51c6da5b169",
  "deadline": {
    "source": "research/automatic-decisions/E2_JOINT_DEADLINE_ACCEPTANCE.md",
    "scope": "descriptive_one_rep_per_configuration",
    "rows": [
      {
        "sla": 0.1,
        "n": 32,
        "better": 28,
        "deltaLoss": -0.13804909,
        "deltaFailure": -0.03903363,
        "serviceTimeout": 0.07325715,
        "queries": 0.22571437
      },
      {
        "sla": 0.25,
        "n": 32,
        "better": 21,
        "deltaLoss": -0.07808953,
        "deltaFailure": -0.01875018,
        "serviceTimeout": 0.05115838,
        "queries": 0.25479028
      },
      {
        "sla": 0.5,
        "n": 32,
        "better": 14,
        "deltaLoss": 0.02311607,
        "deltaFailure": 0.00228735,
        "serviceTimeout": 0.01524647,
        "queries": 0.34889284
      },
      {
        "sla": 1,
        "n": 32,
        "better": 9,
        "deltaLoss": 0.08179419,
        "deltaFailure": 0.01592978,
        "serviceTimeout": 0.00053434,
        "queries": 0.36509042
      }
    ]
  },
  "reserve": {
    "source": "research/automatic-decisions/E2_QUEUE_P2_HYSTERESIS.md",
    "root": 202612081,
    "pilotReps": 12,
    "confirmReps": 64,
    "baseline": "Q3-O0",
    "selected": "Q1-O0",
    "scope": "frozen_pilot_grid_and_independent_confirmation_not_certificate",
    "pilot": [
      {
        "id": "Q1-O0",
        "empiricalCells": 16,
        "worstLoss": 1.1176910273394278,
        "on": 1,
        "off": 0
      },
      {
        "id": "Q2-O0",
        "empiricalCells": 16,
        "worstLoss": 1.1312645330026514,
        "on": 2,
        "off": 0
      },
      {
        "id": "Q2-O1",
        "empiricalCells": 16,
        "worstLoss": 1.1312645330026514,
        "on": 2,
        "off": 1
      },
      {
        "id": "Q3-O0",
        "empiricalCells": 16,
        "worstLoss": 1.1401165569406972,
        "on": 3,
        "off": 0
      },
      {
        "id": "Q3-O1",
        "empiricalCells": 16,
        "worstLoss": 1.1401108969830465,
        "on": 3,
        "off": 1
      },
      {
        "id": "Q3-O2",
        "empiricalCells": 16,
        "worstLoss": 1.1400621466990477,
        "on": 3,
        "off": 2
      },
      {
        "id": "Q4-O0",
        "empiricalCells": 16,
        "worstLoss": 1.1400621466990477,
        "on": 4,
        "off": 0
      },
      {
        "id": "Q4-O1",
        "empiricalCells": 16,
        "worstLoss": 1.1400621466990477,
        "on": 4,
        "off": 1
      },
      {
        "id": "Q4-O2",
        "empiricalCells": 16,
        "worstLoss": 1.1400621466990477,
        "on": 4,
        "off": 2
      },
      {
        "id": "Q4-O3",
        "empiricalCells": 16,
        "worstLoss": 1.1400621466990477,
        "on": 4,
        "off": 3
      }
    ],
    "confirm": [
      {
        "id": "Q1-O0",
        "base": 3,
        "priority": true,
        "on": 1,
        "off": 0,
        "gain": 1.5,
        "acquisition": "deadline",
        "complete": true,
        "empiricalCells": 16,
        "certifiedCells": 0,
        "worst": {
          "coverage": 0.44174776396252774,
          "failureAll": 0.11722981207901198,
          "endFN": 0.21454482762173316,
          "endFP": 0.07612042552627206,
          "slaSuccess": 0.8827701879209879,
          "lossIncludingDrain": 1.0607506512114242
        },
        "staffCost": 0.1512008200005492,
        "reserveHours": 0.2049900492998339
      },
      {
        "id": "Q3-O0",
        "base": 3,
        "priority": true,
        "on": 3,
        "off": 0,
        "gain": 1.5,
        "acquisition": "deadline",
        "complete": true,
        "empiricalCells": 16,
        "certifiedCells": 0,
        "worst": {
          "coverage": 0.46996881662696527,
          "failureAll": 0.12686529718032735,
          "endFN": 0.23209680384827155,
          "endFP": 0.07655450918338123,
          "slaSuccess": 0.8731347028196725,
          "lossIncludingDrain": 1.0656173914479958
        },
        "staffCost": 0.14923725752711609,
        "reserveHours": 0.050226795502577234
      }
    ]
  }
};
