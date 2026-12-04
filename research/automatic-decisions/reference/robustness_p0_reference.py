"""Independent finite-grid verification of E2.5 fixed-policy TV inequalities.

Run: python research/automatic-decisions/reference/robustness_p0_reference.py
This is an exhaustive check on a small finite grid, not a proof or a JS parity test.
"""
import itertools

import numpy as np


def verify():
    pi, c, b, f, d = .35, 1.25, 6., 2., .6
    max_loss = max(b, f, d, c)
    q = np.array([(i, j, 5-i-j) for i in range(6) for j in range(6-i)], dtype=float)/5
    laws = np.array([np.stack(((1-pi)*a, pi*z)) for a, z in itertools.product(q, q)])
    distance = np.abs(laws[:, None]-laws[None, :]).sum(axis=(2, 3))/2
    excess = dict.fromkeys(("risk", "coverage", "FN", "FP", "violation"), -np.inf)
    checks = 0
    for actions in itertools.product(range(3), repeat=3):
        a = np.array(actions)
        auto = a != 2
        losses = np.array([np.choose(a, [0., f, c]), np.choose(a, [b, d, c])])
        mass = laws.sum(1)
        w = (laws*losses).sum(1)
        risk = w.sum(1)
        coverage = mass[:, auto].sum(1)
        fn = laws[:, 1, a == 0].sum(1)/pi
        fp = laws[:, 0, a == 1].sum(1)/(1-pi)
        slack = c-np.divide(w, mass, out=np.zeros_like(w), where=mass > 0)
        violation = (mass*((slack < -1e-12) & auto)).sum(1)
        upper = np.minimum(1, coverage[:, None]+distance)
        for t in np.array([1e-6, 1e-4, .001, .005, .01, .025, .05, .1, .2, .4, .8, 1])*max_loss:
            low = (mass*((slack < t+1e-12) & auto)).sum(1)
            upper = np.minimum(upper, low[:, None]+(1+max_loss/t)*distance)
        upper = np.where(distance == 0, violation[:, None], upper)
        residuals = {
            "risk": risk[None, :]-(risk[:, None]+max_loss*distance),
            "coverage": coverage[:, None]-distance-coverage[None, :],
            "FN": fn[None, :]-(fn[:, None]+distance/pi),
            "FP": fp[None, :]-(fp[:, None]+distance/(1-pi)),
            "violation": violation[None, :]-upper,
        }
        for k, v in residuals.items():
            excess[k] = max(excess[k], float(v.max()))
        checks += distance.size*5
    assert max(excess.values()) < 1e-10, excess
    return {"laws": len(laws), "policies": 27, "inequalities": checks, "max_excess": excess}


if __name__ == "__main__":
    print(verify())
