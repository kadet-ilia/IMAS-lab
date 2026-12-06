"""Independent full-observation LP, not the six-action compressed problem."""
import json
import sys
import numpy as np
from scipy.optimize import linprog


def check(w):
    c = w["config"]
    p = np.asarray(w["law"]["joint"], dtype=float)
    a = np.asarray(w["law"]["actions"], dtype=int)
    n = len(a)
    x = p.reshape(-1)
    I = np.eye(2*n)
    eq = np.zeros((2, 4*n))
    eq[0, :n] = 1
    eq[1, n:2*n] = 1
    ub = np.vstack((np.c_[I, -I], np.c_[-I, -I], np.r_[np.zeros(2*n), np.ones(2*n)]))
    rhs = np.r_[x, -x, 2*w["epsilon"]]
    h = {
        "loss": np.r_[np.choose(a, [0, c["f"], c["c"]]), np.choose(a, [c["b"], c["d"], c["c"]])],
        "coverage": -np.tile(a != 2, 2).astype(float),
        "fn": np.r_[np.zeros(n), (a == 0)/c["prior"]],
        "fp": np.r_[(a == 1)/(1-c["prior"]), np.zeros(n)],
    }
    errors = []
    for metric, coeff in h.items():
        opt = linprog(np.r_[-coeff, np.zeros(2*n)], A_ub=ub, b_ub=rhs, A_eq=eq,
                      b_eq=[1-c["prior"], c["prior"]], bounds=(0, None), method="highs")
        assert opt.success, opt.message
        sign = -1 if metric == "coverage" else 1
        actual = w["bounds"][metric]
        target = np.asarray(actual["witness"])
        # Lift the compressed witness to full observations independently.
        lifted = p.copy()
        for cls in range(2):
            for act in range(3):
                idx = np.flatnonzero(a == act)
                if not len(idx):
                    assert abs(target[cls, act]) < 1e-10
                    continue
                old = p[cls, idx].sum()
                new = target[cls, act]
                if new <= old and old > 0:
                    lifted[cls, idx] *= new/old
                else:
                    lifted[cls, idx[0]] += new-old
        assert np.min(lifted) >= -1e-10
        assert np.max(np.abs(lifted.sum(axis=1)-[1-c["prior"], c["prior"]])) < 1e-9
        assert np.abs(lifted-p).sum()/2 <= w["epsilon"]+1e-9
        errors += [abs(sign*(-opt.fun)-actual["value"]), abs(sign*(coeff@lifted.reshape(-1))-actual["value"])]
    return errors


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as file:
        data = json.load(file)
    errors = [e for w in data["prior"]["witnesses"] for e in check(w)]
    assert errors and max(errors) < 1e-8, max(errors, default=float("inf"))
    print(json.dumps({"full_observation_LPs":len(errors)//2,"max_error":max(errors)}))
