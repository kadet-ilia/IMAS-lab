"""Independent transport LP, generative-law and reconstructed-witness checks."""
import json
import sys
import itertools
import numpy as np
from scipy.optimize import linprog

def check(rec):
    n = rec["n"]
    full = list(itertools.product([0, 1], repeat=n))
    patterns = list(itertools.product([None, 0, 1], repeat=n))
    pairs = [(y, o) for y, a in enumerate(full) for o, b in enumerate(patterns)
             if all(v is None or v == a[j] for j, v in enumerate(b))]
    K = len(patterns)
    h, q, response = map(np.asarray, [rec["h"], rec["q"], rec["response"]])
    p = np.asarray(rec["hist"], float); p /= p.sum()
    lo = np.maximum(0, p-rec["radius"]); hi = np.minimum(1, p+rec["radius"])
    A = np.array([[float(o == j) for y,o in pairs] for j in range(K)])
    r = linprog([-h[y] for y,o in pairs], A_ub=np.vstack([A,-A]), b_ub=np.r_[hi,-lo],
                A_eq=np.ones((1,len(pairs))), b_eq=[1], bounds=(0,None), method="highs")
    assert r.success
    assert abs(-r.fun-rec["completion"]["upper"]) < 1e-7
    z = q @ response
    assert abs(q.sum()-1)<1e-9 and np.allclose(response.sum(axis=1),1)
    assert np.all(z>=lo-1e-9) and np.all(z<=hi+1e-9)
    assert np.isclose(q @ h, rec["truth"])
    g = rec["global"]
    assert g["upper"]>=q @ h-1e-7 and g["upper"]<=rec["completion"]["upper"]+1e-7
    w = g["witness"]
    if w is not None:
        q = np.asarray(w["q"]); r = np.asarray(w["r"])
        assert np.all(q>=-1e-8) and np.isclose(q.sum(),1)
        if rec["gamma"]==1:
            R = np.zeros((len(full),K))
            for y,o in pairs: R[y,o]=r[o]
        else:
            R = np.zeros((len(full),K))
            for i,(y,o) in enumerate(pairs): R[y,o]=r[i]
            for o in range(K):
                a=[R[y,o] for y,j in pairs if j==o]
                assert max(a)<=rec["gamma"]*min(a)+1e-8
        assert np.all(R>=-1e-8) and np.allclose(R.sum(axis=1),1,atol=1e-8)
        z=q@R
        assert np.all(z>=lo-1e-8) and np.all(z<=hi+1e-8)
        assert np.isclose(q@h,w["value"],atol=1e-8)
        assert w["value"]<=g["upper"]+1e-8
    return w is not None

if __name__=="__main__":
    rows=json.load(open(sys.argv[1],encoding="utf-8"))
    w=sum(check(r) for r in rows)
    print("E2.22 independent transport LP:",len(rows),"cases;",w,"witnesses")
