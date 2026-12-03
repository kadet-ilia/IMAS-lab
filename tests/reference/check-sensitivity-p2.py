"""Independent Python verification of numerical results and declared scopes.
No JS execution, no imported JS formulas or external Python packages.
Usage: python tests/reference/check-sensitivity-p2.py e2-sensitivity-p2.json
"""
import json
import math
import statistics as st
import sys
from itertools import combinations

METHODS = (3, 4, 6, 7, 8, 9, 10, 11)
METRICS = ("loss", "coverage", "fn", "fp", "correctAuto", "autoError",
           "violation", "tight", "upperRisk")
TOL = 3e-8
checks = 0


def finite(x):
    return type(x) in (int, float) and math.isfinite(x)


def close(x, y, label=""):
    global checks
    checks += 1
    if y is None:
        assert x is None, (label, x, y)
    else:
        assert finite(x) and math.isclose(x, y, abs_tol=TOL, rel_tol=TOL), (label, x, y)


def half_square(a, b):
    # Equivalent independent expression: average of off-diagonal cross-products.
    d = [x-y for x, y in zip(a, b)]
    return sum(x*y for i, x in enumerate(d) for j, y in enumerate(d) if i != j) / (2*len(d)*(len(d)-1))


def vector(block, tag, method, metric, R):
    points = sorted((p for p in block["points"] if p["tag"] == tag), key=lambda p:p["rep"])
    assert [p["rep"] for p in points] == list(range(R))
    v = [next(x[metric] for x in p["comparison"] if x["method"] == method) for p in points]
    return v if all(finite(x) for x in v) else None


def closed_values(blocks, d, dep, method, metric, R):
    allmask = (1 << d)-1
    masks = (set(range(1, allmask)) if dep else
             ({1 << i for i in range(d)} |
              {allmask ^ (1 << i) for i in range(d)} |
              {(1 << i) | (1 << j) for i, j in combinations(range(d), 2)}) - {allmask})
    q = []
    for block in blocks:
        a, b = vector(block, "A", method, metric, R), vector(block, "B", method, metric, R)
        vs = {m: vector(block, str(m), method, metric, R) for m in masks}
        if a is None or b is None or any(v is None for v in vs.values()):
            continue
        q.append((half_square(a,b), (st.variance(a)+st.variance(b))/2,
                  {m:half_square(a,h) for m,h in vs.items()}))
    return q


def estimate(q, d, dep):
    empty = ([{"first":None,"total":None,"shapley":None} for _ in range(d)],
             {(i,j):None for i,j in combinations(range(d),2)})
    if len(q)<2:
        return None,None,*empty
    v = st.mean(x[0] for x in q)
    noise = st.mean(x[1] for x in q)
    if v <= 1e-20:
        return v,noise,*empty
    allmask = (1 << d)-1
    C = {0:0, allmask:1}
    for m in q[0][2]:
        C[m] = 1-st.mean(x[2][m] for x in q)/v
    f = []
    for i in range(d):
        bit = 1 << i
        if dep:
            phi=sum((C[m|bit]-C[m])/(d*math.comb(d-1,m.bit_count()))
                    for m in range(allmask+1) if not m&bit)
            f.append({"first":None,"total":None,"shapley":phi})
        else:
            f.append({"first":C[bit],"total":1-C[allmask^bit],"shapley":None})
    pairs = {} if dep else {(i,j):C[(1<<i)|(1<<j)]-f[i]["first"]-f[j]["first"]
                             for i,j in combinations(range(d),2)}
    return v,noise,f,pairs


def verify_global(campaign):
    cfg = campaign["config"]
    summary = campaign["summary"]
    dep = cfg["experiment"] == "dependentP2"
    for profile in summary["p2"]["profiles"]:
        factors = [x["id"] for x in profile["factors"]]
        blocks = sorted((r for r in campaign["records"] if r["unit"]["profile"]==profile["name"]),
                        key=lambda r:r["unit"]["i"])
        assert len(blocks)==cfg["p2N"]
        for method in METHODS:
            for metric in METRICS:
                q = closed_values(blocks,len(factors),dep,method,metric,cfg["p2R"])
                usable = len(q)==len(blocks) and len(q)>=2
                v,noise,f,pairs=estimate(q if usable else [],len(factors),dep)
                rows=[r for r in summary["rows"] if r["profile"]==profile["name"] and r["method"]==method and r["metric"]==metric]
                assert len(rows)==len(factors)
                for r in rows:
                    i=factors.index(r["factor"])
                    assert r["N"]==len(q)
                    close(r["variance"],v,"variance")
                    close(r["calibrationVariance"],noise,"calibration variance")
                    for k in ("first","total","shapley"):
                        close(r[k],f[i][k],k)
                    for k in (("shapley",) if dep else ("first","total")):
                        lo,hi=r.get(k+"Low"),r.get(k+"High")
                        assert (lo is None and hi is None) or (finite(lo) and finite(hi) and lo<=hi and r[k+"Valid"]>=math.ceil(.9*cfg["p2Bootstrap"]))
                if dep and v is not None and v>1e-20:
                    close(sum(r["shapley"] for r in rows),1,"Shapley sum")
                if not dep:
                    for r in summary["aux"]:
                        if r["profile"]==profile["name"] and r["method"]==method and r["metric"]==metric:
                            close(r["second"],pairs[(factors.index(r["factor1"]),factors.index(r["factor2"]))],"S_ij")
                for r in summary["p2"]["convergence"]:
                    if r["profile"]==profile["name"] and r["method"]==method and r["metric"]==metric:
                        vv,nn,ff,pp=estimate(q[:r["N"]],len(factors),dep)
                        close(r["variance"],vv,"prefix variance")
                        for k in ("first","total","shapley"): close(r[k],ff[factors.index(r["factor"])][k],"prefix "+k)


def verify_actions(campaign):
    cfg=campaign["config"]
    for block in campaign["records"]:
        u=block["unit"]
        for point in block["points"]:
            vals=point.get("values",{})
            p=vals.get("prior",cfg["prior"])
            b,f,d,c=(vals.get(k,cfg[k]) for k in ("b","f","d","c"))
            m=u.get("m",vals.get("m",cfg["m"]))
            for row in point["counts"]:
                for counts in row:
                    assert sum(counts)==m and all(type(x)==int and x>=0 for x in counts)
            assert sorted(x["method"] for x in point["comparison"])==list(METHODS)
            for x in point["comparison"]:
                close(x["coverage"],x["miss"]+x["false"]+x["true_positive"]+x["true_negative"],"action mass")
                close(x["loss"],b*x["miss"]+f*x["false"]+d*x["true_positive"]+c*(1-x["coverage"]),"loss")
                close(x["fn"],x["miss"]/p,"FN")
                close(x["fp"],x["false"]/(1-p),"FP")
                if u.get("scenario") in (4,7,8):
                    assert x["tight"] is None
        if "scenario" in u or cfg["experiment"]=="factorialP2":
            rs=[r for r in campaign["summary"]["rows"] if (r.get("scenario"),r.get("m"))==(u.get("scenario"),u.get("m"))] if "scenario" in u else [r for r in campaign["summary"]["rows"] if r["profile"]==u["profile"] and r["point"]==u["i"]]
            assert len(rs)==8
            for row in rs:
                v=[next(x for x in p["comparison"] if x["method"]==row["method"]) for p in block["points"]]
                for k in METRICS:
                    a=[x.get(k) for x in v]
                    close(row[k],st.mean(a) if all(finite(x) for x in a) else None,"mean "+k)
    for row in campaign["summary"]["p2"].get("domains",[]):
        assert 10 not in row["methods"]


def main():
    data=json.load(open(sys.argv[1],encoding="utf-8"))
    assert data["schema"]=="e2-sensitivity-p2-acceptance-1"
    assert {x["experiment"] for x in data["campaigns"]}=={"globalP2","dependentP2","factorialP2","scenarioP2"}
    for x in data["campaigns"]:
        verify_actions(x)
        if x["experiment"] in ("globalP2","dependentP2"):
            verify_global(x)
        print(x["experiment"], "verified")
    print("Independent Python numerical checks:",checks)

if __name__=="__main__":
    main()
