"""Independent arithmetic verification of frozen finite empirical objective tables.
Does not certify the underlying M6 law or independently fit its parameters.
"""
import json
import math
import sys
from pathlib import Path
import numpy as np

def verify(row):
    b = row["benchmark"]
    data = b["objectiveRows"]
    v = np.array([a["values"] for a in data], dtype=float)
    d = b["dimensions"]
    found = np.array([a["found"] for a in data], dtype=bool)
    z = v[:, :d]
    def front(a):
        weak = (a[:, None, :] <= a[None, :, :] + 1e-12).all(axis=2)
        strict = (a[:, None, :] < a[None, :, :] - 1e-12).any(axis=2)
        return ~(weak & strict).any(axis=0)
    full = front(z)
    sub = front(z[found])
    span = np.maximum(1e-12, np.ptp(z, axis=0))
    dif = (z[found][sub, None, :] - z[full][None, :, :]) / span
    eps = max(0., float(np.max(np.min(np.maximum(0., dif.max(axis=2)), axis=0))))
    assert int(full.sum()) == b["exactFront"]
    assert int(sub.sum()) == b["foundFront"]
    assert int((full & found).sum()) == b["exactFrontFound"]
    assert math.isclose(eps, b["epsilon"], abs_tol=1e-9)
    for r in b["sensitivity"]:
        vals = v @ np.array(r["weights"], dtype=float)
        assert math.isclose(float(vals.min()), r["exactObjective"], abs_tol=1e-9)
        assert math.isclose(float(vals[found].min()), r["foundObjective"], abs_tol=1e-9)
        assert math.isclose(float(vals[found].min()-vals.min()), r["regret"], abs_tol=1e-9)
    return 1

if __name__ == "__main__":
    n = 0
    for p in sorted(Path(sys.argv[1]).glob("records-*.jsonl")):
        for line in p.open(encoding="utf-8"):
            obj = json.loads(line)
            for row in obj["rows"]:
                n += verify(row)
    if n == 0:
        raise SystemExit("No objective tables")
    print("E2.24 independent front verification:", n, "tables")
