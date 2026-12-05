"""Independent checks for A2 P2 derived research diagnostics.
Reconstruct paired bootstrap from exported raw blocks using Python.
No JS execution. This is numerical verification, not field validation.
"""
import json, math, sys, runpy, hashlib
from pathlib import Path
from itertools import combinations
ref = runpy.run_path(str(Path(__file__).with_name("check-sensitivity-p2.py")))
finite, close, closed_values, estimate = (ref[k] for k in ("finite","close","closed_values","estimate"))
MASK=2**32-1
def rng(seed):
    a=seed&MASK or 1
    while True:
        a^=(a<<13)&MASK; a^=a>>17; a^=(a<<5)&MASK
        yield a/2**32
def interval(values,B,alpha):
    a=sorted(v for v in values if finite(v))
    if len(a)<math.ceil(.9*B) or B*alpha/2<1: return None,None
    def q(p):
        k=p*(len(a)-1);i=int(k)
        return a[i]+(a[min(i+1,len(a)-1)]-a[i])*(k-i)
    return q(alpha/2),q(1-alpha/2)
def rank_draws(c,profile):
    cfg=c["config"];d=len(json.loads(cfg["p2Factors"]));dep=cfg["experiment"]=="dependentP2";k="shapley" if dep else "total"
    blocks=sorted((r for r in c["records"] if r["unit"]["profile"]==profile),key=lambda r:r["unit"]["i"])
    q=closed_values(blocks,d,dep,6,"loss",cfg["p2R"])
    if len(q)!=len(blocks):return None
    seed=(cfg["seed"]+(2200000+600+1)*0x9e3779b9)&MASK
    r=rng(seed);B=cfg["p2Bootstrap"]
    point=[v[k] for v in estimate(q,d,dep)[2]]
    draws=[[v[k] for v in estimate([q[int(next(r)*len(q))] for _ in q],d,dep)[2]] for _ in range(B)]
    valid=[v for v in draws if all(finite(x) for x in v)]
    row=next(x for x in c["summary"]["p2"]["research"]["ranks"] if x["profile"]==profile and x["method"]==6 and x["metric"]=="loss")
    assert row["valid"]==len(valid)
    for x in row["comparisons"]:
        i,j=x["i"],x["j"];lo,hi=interval([v[i]-v[j] for v in valid],B,cfg["p2CI"]/math.comb(d,2))
        close(x["delta"],point[i]-point[j] if all(finite(v) for v in point) else None,"rank delta")
        if not all(finite(v) for v in point):lo=hi=None
        close(x["low"],lo,"rank low");close(x["high"],hi,"rank high")
    if all(finite(v) for v in point) and len(valid)>=math.ceil(.9*B):
        shares=[sum(1/sum(abs(t-max(v))<=1e-10 for t in v) for v in valid if abs(v[i]-max(v))<=1e-10)/len(valid) for i in range(d)]
        for a,b in zip(row["topShares"],shares):close(a,b,"bootstrap top share")
    return point,draws
def check_global(c):
    ref["verify_actions"](c);ref["verify_global"](c)
    d={p["name"]:rank_draws(c,p["name"]) for p in c["summary"]["p2"]["profiles"]}
    if d.get("base") and d.get("alternative"):
        a,b=d["base"],d["alternative"];cfg=c["config"];B=cfg["p2Bootstrap"]
        p=next(x for x in c["summary"]["p2"]["research"]["profileComparisons"] if x["method"]==6 and x["metric"]=="loss")
        for r in p["differences"]:
            i=r["i"];lo,hi=interval([y[i]-x[i] for x,y in zip(a[1],b[1]) if finite(x[i]) and finite(y[i])],B,cfg["p2CI"]/len(a[0]))
            if not (finite(a[0][i]) and finite(b[0][i])):lo=hi=None
            close(r["low"],lo,"profile lower");close(r["high"],hi,"profile upper")
def check_domain(c):
    cfg=c["config"];dom=c["summary"]["p2"]["research"]["domain"];records={(r["unit"]["profile"],r["unit"]["i"]):r for r in c["records"]}
    for p in dom["points"]:
        r=records.get((p["profile"],p["point"]))
        if r is None:assert not p["complete"];continue
        for v in p["candidates"]:
            z=[next(x for x in pt["comparison"] if x["method"]==v["method"]) for pt in r["points"]]
            for k,l in dom["limits"].items():
                a=[(x[k]-l if k=="coverage" else l-x[k]) for x in z if finite(x[k])]
                close(v["mean"][k],sum(a)/len(a) if len(a)==len(z) else None,"domain mean")
                close(v["worst"][k],min(a) if len(a)==len(z) else None,"domain worst")
            assert 10 not in p["meanMethods"]+p["allMethods"]
            if v["defined"]:assert v["meanPass"]==all(x>=0 for x in v["mean"].values()) and v["allPass"]==all(x>=0 for x in v["worst"].values())
        for field,flag in (("meanMethods","meanPass"),("allMethods","allPass")):
            cand=[v for v in p["candidates"] if v[flag] is True]
            best=min((v["meanLoss"] for v in cand),default=None)
            assert p[field]==[v["method"] for v in cand if abs(v["meanLoss"]-best)<=1e-10]
def main():
    x=json.load(open(sys.argv[1],encoding="utf-8"));assert x["schema"]=="e2-a2-research-p2-1";assert not x["scientificAcceptance"] and not x["operationalApproval"]
    f=x["frozen"];assert len({f["discoverySeed"],f["confirmationSeed"],f["challengeSeed"]})==3
    manifest=json.load(open(sys.argv[1]+".plan.json",encoding="utf-8"));assert manifest["sha"]==x["sha"] and manifest["frozen"]==f and json.loads(manifest["canonical"])==f
    assert hashlib.sha256(manifest["canonical"].encode()).hexdigest()==manifest["hash"]==x["planHash"]
    assert [r["id"] for r in x["runs"]]==[r["id"] for r in f["settings"]]
    for r in x["runs"]:
        a,b=r["discovery"],r["confirmation"];assert a["config"]["seed"]==f["discoverySeed"] and b["config"]["seed"]==f["confirmationSeed"]
        assert a["summary"]["p2"]["complete"] and b["summary"]["p2"]["complete"]
        if r["id"]=="domain":
            check_domain(a);check_domain(b);check_domain(r["challenge"])
            assert r["challenge"]["config"]["seed"]==f["challengeSeed"]
            assert len(r["challenge"]["records"])==len(r["challenge"]["selection"])
            selected={tuple(json.loads(q["key"])) for q in r["challenge"]["selection"]}
            actual={(u.get("scenario"),u.get("m"),u.get("profile"),u.get("i")) for u in (rec["unit"] for rec in r["challenge"]["records"])}
            assert selected==actual and len(selected)==len(r["challenge"]["selection"])
        else:check_global(a);check_global(b)
        print(r["id"],"verified")
    print("A2 P2 independent verification passed")
if __name__=="__main__":main()
