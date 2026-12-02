"""Independent E2.42 reference: CP, Bernstein, selection, and event recursion.
No JS code. Model probes are checked using a layer-cake simplex support
function, with separate SciPy LP checks of the local extremum.
"""
import json
import math
import sys
import numpy as np
from scipy.stats import beta
from scipy.optimize import linprog

def verify(data):
    checks=0
    worst=0.
    lp_calls=0
    model_probes=0
    def close(a,b,tol=4e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float)
        assert a.shape==b.shape,(a.shape,b.shape)
        err=float(np.max(np.abs(a-b)))
        checks+=a.size;worst=max(worst,err)
        if not math.isfinite(err) or err>tol:raise AssertionError((a,b,err,tol))
    def cp(k,n,a):
        return [0. if k==0 else float(beta.ppf(a,k,n-k+1)),1. if k==n else float(beta.isf(a,k+1,n-k))]
    def upper(h,box,lp=False):
        nonlocal lp_calls
        h=np.asarray(h);box=np.asarray(box);idx=np.argsort(h)
        v=h[idx];l=box[idx,0];u=box[idx,1]
        mass=np.minimum(np.cumsum(u[::-1])[::-1][1:],1-np.cumsum(l)[:-1])
        out=float(v[0]+np.diff(v)@np.clip(mass,0,1))
        if lp:
            opt=linprog(-h,A_eq=[np.ones(len(h))],b_eq=[1.],bounds=box.tolist(),method="highs")
            assert opt.success,opt.message
            close(out,-opt.fun);lp_calls+=1
        return out
    def fold(h,boxes,lp=False):
        a=np.asarray(h,dtype=float)
        for g in range(len(boxes)-1,-1,-1):
            n=len(boxes[g]);a=np.array([upper(v,boxes[g],lp and i==0) for i,v in enumerate(a.reshape(-1,n))])
        assert len(a)==1
        return float(a[0])
    def val(c,H,levels,bern):
        n=c["safeValidationN"];cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]])
        fn=cp(H[1,0],n,levels[0])[1];fp=cp(H[0,1],n,levels[1])[1]
        cov=[cp(H[x,:2].sum(),n,levels[2+x])[0] for x in range(2)]
        risks=[]
        for x in range(2):
            v=cost[x];m=H[x]@v/n;L=np.ptp(v);a=levels[4+x]
            if bern:
                var=H[x]@((v-m)**2)/(n-1);t=math.log(2/a)
                r=m+math.sqrt(2*var*t/n)+7*L*t/(3*(n-1))
            else:r=m+L*math.sqrt(math.log(1/a)/(2*n))
            risks.append(min(v.max(),r))
        return dict(fn=fn,fp=fp,cov=cov,risk=risks)
    def cmp(a,b):
        for k in ["fn","fp","cov","risk"]:close(a[k],b[k])
    def combined(c,*bs):
        w=np.array([1-c["prior"],c["prior"]])
        return dict(fnUpper=min(b["fn"] for b in bs),fpUpper=min(b["fp"] for b in bs),coverageLower=w@np.max([b["cov"] for b in bs],axis=0),lossUpper=w@np.min([b["risk"] for b in bs],axis=0))
    for index,r in enumerate(data):
        c=r["config"];K=len(r["candidates"]);n=c["safeValidationN"]
        equal=np.ones(6)*c["alpha"]/(24*K)
        weight=np.array([c["eventFNWeight"]]+[(1-c["eventFNWeight"])/5]*5)*c["alpha"]/(4*K)
        close(equal,r["equal"]);close(weight,r["weighted"])
        close(r["calibrationAlpha"]+r["validationAlpha"],c["alpha"])
        hist=r["validationHist"];assert all(sum(v for _,v in a)==n for a in hist)
        for v in r["candidates"]:
            H=np.array(v["H"]);assert np.all(H.sum(axis=1)==n)
            if v["structural"]:
                assert np.all(H[:,:2]==0)
                base=extra=dict(fn=0,fp=0,cov=[0,0],risk=[c["c"]]*2)
            else:
                base=val(c,H,equal,False);extra=val(c,H,weight,True)
            cmp(base,v["base"]);cmp(extra,v["extra"])
            for j,B in enumerate([combined(c,v["base"]),combined(c,v["base"],v["model"]),combined(c,v["base"],v["model"],v["extra"])]):
                for key,value in B.items():close(value,v["bounds"][j][key])
                b=v["bounds"][j]
                assert v["feasible"][j]==(r["compatible"] and b["fnUpper"]<=c["safeFN"] and b["fpUpper"]<=c["safeFP"] and b["coverageLower"]>=c["safeCoverage"])
        for j in range(3):
            eligible=sorted([v for v in r["candidates"] if v["feasible"][j]],key=lambda v:(v["bounds"][j]["lossUpper"],-v["bounds"][j]["coverageLower"],v["id"]))
            assert r["choices"][j]==(eligible[0]["id"] if eligible else None)
            assert r["feasibleCounts"][j]==len(eligible)
        for pr in r["probes"]:
            A=np.array(pr["actions"]);model=pr["model"];boxes=r["boxes"]
            H=np.array([[sum(v for i,v in a if A[i]==act) for act in range(3)] for a in hist])
            candidate=next(v for v in r["candidates"] if v["id"]==pr["id"])
            assert np.array_equal(H,candidate["H"])
            lp=index<8
            cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]])
            ref=dict(fn=fold(A==0,boxes[1],lp),fp=fold(A==1,boxes[0],lp),cov=[1-fold(A==2,b,lp) for b in boxes],risk=[fold(cost[x,A],b,lp) for x,b in enumerate(boxes)])
            cmp(ref,model);model_probes+=1
    return dict(cases=len(data),checks=checks,lp_calls=lp_calls,model_probes=model_probes,max_absolute_error=worst,scope="Independent CP/Bernstein bounds, candidate selection, common validation histograms and recursive event probes. Not full independent enumeration of all aggregate metrics.")
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
