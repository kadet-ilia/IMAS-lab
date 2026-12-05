"""Independent finite birth-death reference and accounting checks; standard library only."""
import json
import math
import sys
from pathlib import Path
from fractions import Fraction

def exact(lam, mu, s, K):
    # Direct rational product, independent of production log-weight recursion.
    a = Fraction(str(lam)) / Fraction(str(mu))
    weights = [Fraction(1)]
    for n in range(1, K + 1):
        weights.append(a ** n / (math.factorial(min(n, s)) * s ** max(0, n-s)))
    z = sum(weights)
    p = [float(w/z) for w in weights]
    throughput = lam * (1-p[-1])
    L = sum(n*v for n,v in enumerate(p))
    Lq = sum(max(0,n-s)*v for n,v in enumerate(p))
    busy = sum(min(n,s)*v for n,v in enumerate(p))
    return dict(p=p,blocking=p[-1],throughput=throughput,L=L,Lq=Lq,busy=busy,utilization=busy/s,W=L/throughput if throughput else None,Wq=Lq/throughput if throughput else None)

def close(x,y):
    if x is None or y is None:
        assert x is y
    else:
        assert math.isclose(x,y,rel_tol=1e-10,abs_tol=1e-10),(x,y)

def verify(root):
    c=json.loads((root/"config.json").read_text())
    records=json.loads((root/"records.json").read_text())
    summary=json.loads((root/"summary.json").read_text())
    expected={(load,a,b,r) for load in (.6,.9,1.15) for a in ("poisson","peak","mmpp") for b in ("exponential","deterministic","hyperexponential") for r in range(c["q2Reps"])}
    seen=set()
    by={}
    count=0
    checks=0
    for v in records:
        u=v["unit"]; k=(u["load"],u["arrival"],u["service"],u["rep"])
        assert k not in seen; seen.add(k)
        o=v["observed"]; count+=o["N"]
        assert o["A"]+o["B"]==o["N"] and o["finished"]==o["A"]
        assert o["A"]+o["carryStart"]-o["D"]-o["carryEnd"]==0
        for fld in ("calendarResidual","queueResidual","systemResidual","occupationResidual","probabilityResidual"):
            close(o[fld],0)
        close(sum(o["p"]),1)
        close(sum(i*x for i,x in enumerate(o["p"])),o["L"])
        close(sum(max(0,i-v["s"])*x for i,x in enumerate(o["p"])),o["Lq"])
        close(o["D"]/(c["q2Horizon"]-c["q2Warmup"]),o["throughput"])
        close(o["B"]/o["N"] if o["N"] else None,o["blocking"])
        by.setdefault(k[:3],[]).append(o)
        if v["exact"] is not None:
            e=exact(v["lambda"],v["mu"],v["s"],v["K"])
            for name,val in e.items():
                if name=="p":
                    for x,y in zip(val,v["exact"][name],strict=True):close(x,y)
                else:close(val,v["exact"][name])
            checks+=1
        d=v["drift"]; assert d["positiveRecurrent"]==(v["lambda"]<v["s"]*v["mu"])
        if d["threshold"] is not None:
            n=d["threshold"]; assert v["lambda"]*(2*n+1)+v["mu"]*min(n,v["s"])*(1-2*n)<0
    assert seen==expected and summary["complete"] and summary["completed"]==len(expected)
    for r in summary["rows"]:
        a=by[(r["load"],r["arrival"],r["service"])]
        for m in ("blocking","throughput","L","Lq","utilization","W","Wq"):
            x=[v[m] for v in a if v[m] is not None]; close(r[m],sum(x)/len(x) if x else None)
    print(json.dumps({"schema":summary["schema"],"records":len(records),"arrivals":count,"analytic_checks":checks,"status":"passed"}))

if __name__=="__main__":
    verify(Path(sys.argv[1]))
