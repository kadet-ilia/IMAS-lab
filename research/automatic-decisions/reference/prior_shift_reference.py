"""Independent SciPy verification from primary E2.38 frequencies and candidates.
No JS code and no random-number replication. LP checks the prior identified interval.
"""
import json
import math
import sys
import numpy as np
from scipy.optimize import linprog
from scipy.stats import beta

def verify(data):
    nchecks = 0
    worst = 0.
    def close(a,b,tol=4e-8):
        nonlocal nchecks,worst
        err=abs(float(a)-float(b))
        nchecks+=1
        worst=max(worst,err)
        if not math.isfinite(err) or err>tol:
            raise AssertionError((a,b,err,tol))
    def cp(k,n,a):
        return [0. if k==0 else float(beta.ppf(a,k,n-k+1)),
                1. if k==n else float(beta.isf(a,k+1,n-k))]
    def endpoint(pi,v):
        values=[(1-p)*v[0]+p*v[1] for p in pi]
        return min(values),max(values)
    def check_range(a,b):
        if a is None or b is None:
            assert a is None and b is None
        else:
            for x,y in zip(a,b):close(x,y)
    for r in data:
        c=r["config"]; F=len(r["features"]); a=r["priorAlpha"]
        close(a,c["alpha"]/(3*(6*F+2)),1e-14)
        delta=c["priorDriftBound"]; rows=[]; rhs=[]
        for f in r["features"]:
            # The JS quantiles are conservatively widened; use their rounded
            # endpoints for the LP after independently checking the quantiles.
            for field,k,n in [("source0","k0","priorSourceN"),("source1","k1","priorSourceN"),("target","kt","priorTargetN")]:
                for v,w in zip(f[field],cp(f[k],c[n],a)):close(v,w)
            l0=max(0,f["source0"][0]-delta); u0=min(1,f["source0"][1]+delta)
            l1=max(0,f["source1"][0]-delta); u1=min(1,f["source1"][1]+delta)
            rows.extend([[l1-l0],[u0-u1]]);rhs.extend([f["target"][1]-l0,u0-f["target"][0]])
        p0=linprog([1.],A_ub=rows,b_ub=rhs,bounds=[(0,1)],method="highs")
        p1=linprog([-1.],A_ub=rows,b_ub=rhs,bounds=[(0,1)],method="highs")
        interval=[p0.x[0],p1.x[0]] if p0.success and p1.success else None
        check_range(r["ranges"][0]["range"],interval)
        audit=[0.,1.] if r["auditK"] is None else cp(r["auditK"],c["priorAuditN"],a)
        check_range(r["auditRaw"],audit)
        # Reuse widened raw endpoints for exact intersection check.
        audit=[max(0,r["auditRaw"][0]-c["priorLagBound"]),min(1,r["auditRaw"][1]+c["priorLagBound"])]
        check_range(r["ranges"][1]["range"],audit)
        combined=None if interval is None else [max(interval[0],audit[0]),min(interval[1],audit[1])]
        if combined is not None and combined[0]>combined[1]:combined=None
        check_range(r["ranges"][2]["range"],combined)
        pi=r["ranges"][2]["range"]; K=len(r["candidates"])
        if pi is None:
            assert K==0 and r["selected"] is None
            continue
        close(r["validationAlpha"],c["alpha"]/(3*6*K),1e-14)
        n=c["safeValidationN"]; a=r["validationAlpha"]; tv=np.array(r["tv"]); L=max(c["b"],c["f"],c["d"],c["c"])
        cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]])
        h=math.sqrt(math.log(1/a)/(2*n))
        for v in r["candidates"]:
            H=np.array(v["validationCounts"]); q=np.array(v["nominalCounts"])
            assert np.all(H.sum(axis=1)==n)
            for x in q.sum(axis=1):close(x,1)
            if v.get("escalate"):
                expected=[0,0,0,c["c"]]
            else:
                fn=min(1,cp(H[1,0],n,a)[1]+delta,q[1,0]+tv[1]+delta)
                fp=min(1,cp(H[0,1],n,a)[1]+delta,q[0,1]+tv[0]+delta)
                cov=np.maximum(np.clip([cp(H[0,:2].sum(),n,a)[0]-delta,cp(H[1,:2].sum(),n,a)[0]-delta],0,1),np.clip(q[:,:2].sum(axis=1)-tv-delta,0,1))
                risk=np.minimum(np.minimum(L,(H*cost).sum(axis=1)/n+L*(h+delta)),(q*cost).sum(axis=1)+L*(tv+delta))
                expected=[fn,fp,endpoint(pi,cov)[0],endpoint(pi,risk)[1]]
            for key,y in zip(["fnUpper","fpUpper","coverageLower","lossUpper"],expected):close(v[key],y)
            assert v["feasible"]==(v["fnUpper"]<=c["safeFN"] and v["fpUpper"]<=c["safeFP"] and v["coverageLower"]>=c["safeCoverage"])
        vv=sorted((v for v in r["candidates"] if v["feasible"]),key=lambda v:(v["lossUpper"],-v["coverageLower"],v["id"]))
        assert r["selected"]==(vv[0]["id"] if vv else None)
    return dict(cases=len(data),checks=nchecks,max_absolute_error=worst,scope="independent LP prior identification, binomial quantiles and class-wise TV transfer, endpoint mixture, finite candidate selection")
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
