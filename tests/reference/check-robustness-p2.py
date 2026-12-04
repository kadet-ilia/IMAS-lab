"""Independent LP on six joint class-action masses, with absolute-value auxiliaries."""
import json
import sys
import numpy as np
from scipy.optimize import linprog


def check(config, worst):
    p = np.array(worst["evidence"]["classAction"], dtype=float).reshape(-1)
    attainable = np.tile(worst["evidence"]["attainable"], 2)
    eps = worst["epsilon"]
    prior = config["prior"]
    A = np.zeros((2, 12))
    A[0, :3] = 1
    A[1, 3:6] = 1
    I = np.eye(6)
    U = np.vstack((np.c_[I, -I], np.c_[-I, -I], np.r_[np.zeros(6), np.ones(6)]))
    rhs = np.r_[p, -p, 2*eps]
    bounds = [(0, None) if a else (0, 0) for a in attainable] + [(0, None)]*6
    h = {
        "loss": [0, config["f"], config["c"], config["b"], config["d"], config["c"]],
        "coverage": [-1, -1, 0, -1, -1, 0],
        "fn": [0, 0, 0, 1/prior, 0, 0],
        "fp": [0, 1/(1-prior), 0, 0, 0, 0],
    }
    error = 0.
    for k, v in h.items():
        v = np.array(v)
        opt = linprog(np.r_[-v, np.zeros(6)], A_ub=U, b_ub=rhs, A_eq=A,
                      b_eq=[1-prior, prior], bounds=bounds, method="highs")
        assert opt.success, opt.message
        actual = worst["bounds"][k]
        q = np.array(actual["witness"]).reshape(-1)
        assert np.min(q) >= -1e-10 and np.max(np.abs(q[~attainable]), initial=0) < 1e-10
        assert np.max(np.abs(A[:, :6] @ q - [1-prior, prior])) < 1e-9
        assert np.abs(q-p).sum()/2 <= eps+1e-9
        sign = -1 if k == "coverage" else 1
        error = max(error, abs(sign*(-opt.fun)-actual["value"]), abs(sign*(v@q)-actual["value"]))
    assert error < 1e-8, error
    return error


if __name__ == "__main__":
    reports = json.load(open(sys.argv[1], encoding="utf-8"))
    errors = [check(r["config"], w) for r in reports for w in r["result"]["worst"]]
    assert errors
    print(json.dumps({"linear_programs": 4*len(errors), "max_error": max(errors)}))
