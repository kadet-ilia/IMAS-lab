"""Independent SciPy verification of finite-family statistical bounds and selection.
Reads the primary JSON of the pilot. Does not import JS or reproduce its RNG.
"""
import json
import math
import sys
import numpy as np
from scipy.stats import beta

def verify(data):
    nchecks = 0
    worst = 0.
    def close(a,b,tol=3e-8):
        nonlocal nchecks,worst
        err=abs(float(a)-float(b))
        nchecks+=1
        worst=max(worst,err)
        if not math.isfinite(err) or err>tol:
            raise AssertionError((a,b,err,tol))
    for r in data:
        c=r["config"]; n=c["safeValidationN"]; p=c["prior"]; a=r["perBoundAlpha"]; K=len(r["candidates"])
        close(a,c["alpha"]/(2*6*K),1e-14)
        tv=np.array(r["tv"]); L=max(c["b"],c["f"],c["d"],c["c"])
        cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]])
        prior=np.array([1-p,p]); clamp=lambda x:np.clip(x,0,1)
        def lo(k):
            return 0. if k==0 else float(beta.ppf(a,k,n-k+1))
        def hi(k):
            return 1. if k==n else float(beta.isf(a,k+1,n-k))
        for v in r["candidates"]:
            H=np.array(v["validationCounts"]); q=np.array(v["nominalCounts"])
            assert np.all(H.sum(axis=1)==n)
            for x in q.sum(axis=1):close(x,1)
            if v.get("escalate"):
                expected=[0,0,0,c["c"]]
            else:
                fn=min(hi(H[1,0]),min(1,q[1,0]+tv[1]))
                fp=min(hi(H[0,1]),min(1,q[0,1]+tv[0]))
                cov=prior@np.maximum([lo(H[0,:2].sum()),lo(H[1,:2].sum())],clamp(1-q[:,2]-tv))
                h=math.sqrt(math.log(1/a)/(2*n))
                val=np.minimum(L,(H*cost).sum(axis=1)/n+L*h)
                prod=np.minimum(L,(q*cost).sum(axis=1)+L*tv)
                expected=[fn,fp,cov,prior@np.minimum(val,prod)]
            for k,y in zip(["fnUpper","fpUpper","coverageLower","lossUpper"],expected):close(v[k],y)
            assert v["errorFeasible"]==(v["fnUpper"]<=c["safeFN"] and v["fpUpper"]<=c["safeFP"])
            assert v["feasible"]==(v["errorFeasible"] and v["coverageLower"]>=c["safeCoverage"])
        for flag,field in [("feasible","selected"),("errorFeasible","errorOnly")]:
            vv=sorted((v for v in r["candidates"] if v[flag]),key=lambda v:(v["lossUpper"],-v["coverageLower"],v["id"]))
            assert r[field]==(vv[0]["id"] if vv else None)
    return dict(cases=len(data),checks=nchecks,max_absolute_error=worst,scope="SciPy exact one-sided binomial quantiles, TV and validation intersection bounds, finite-family selection; not an external validation")
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
