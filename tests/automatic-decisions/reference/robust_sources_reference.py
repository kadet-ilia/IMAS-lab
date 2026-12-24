"""Independent reconstruction of E2.41 from primary calibration frequencies.
Computes Huber and label inversion extrema, pooled and rank envelopes,
then verifies box-simplex likelihood extrema by SciPy LP for selected probes.
No JS code or RNG.
"""
import json
import math
import sys
import itertools
import numpy as np
from scipy.optimize import linprog

def verify(data):
    checks=0
    worst=0.
    lp_calls=0
    max_lp_width=0.
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float)
        assert a.shape==b.shape,(a.shape,b.shape)
        err=float(np.max(np.abs(a-b)))
        checks+=a.size;worst=max(worst,err)
        if not math.isfinite(err) or err>tol:
            raise AssertionError((a,b,err,tol))
    def valid(box):
        return bool(np.all(box[:,0]<=box[:,1]) and box[:,0].sum()<=1+1e-12 and box[:,1].sum()>=1-1e-12)
    def tight(box):
        if not valid(box):return np.tile([0.,1.],(len(box),1))
        lo=box[:,0];hi=box[:,1]
        return np.clip(np.column_stack([np.maximum(lo,1-hi.sum()+hi)-1e-12,np.minimum(hi,1-lo.sum()+lo)+1e-12]),0,1)
    for r in data:
        c=r["config"];S=c["sourceCount"];k=c["sourceBadBudget"];B=len(c["groups"]);F=r["fit"]
        E=2*S*sum(n+1 for n in c["groups"])
        assert F["E"]==E
        for g,n in enumerate(c["groups"]):
            N=np.array([v["N"] for v in r["declared"]])
            counts=np.array([[row[x][g] for x in range(2)] for row in r["counts"]],dtype=float)
            assert np.all(counts.sum(axis=2)==N[:,None])
            p=counts/N[:,None,None]
            rad=np.sqrt(np.log(2*E/c["alpha"])/(2*N))
            declared=np.array([[v["e"],v["h"]] for v in r["declared"]])
            per=np.zeros((S,n+1,2,2))
            for s,(e,h) in enumerate(declared):
                for x in range(2):close(F["radii"][s][x][g],rad[s])
                for j in range(n+1):
                    R=np.column_stack([np.clip((np.maximum(0,p[s,:,j]-rad[s])-h)/(1-h),0,1),np.clip(np.minimum(1,p[s,:,j]+rad[s])/(1-h),0,1)])
                    vals=[]
                    for a,b,v,w in itertools.product([0,e],[0,e],R[0],R[1]):
                        matrix=np.array([[1-a,a],[b,1-b]])
                        vals.append(np.linalg.solve(matrix,[v,w]))
                    vals=np.array(vals)
                    per[s,j]=np.clip(np.column_stack([vals.min(axis=0)-1e-12,vals.max(axis=0)+1e-12]),0,1)
                close(per[s],F["perSource"][s][g])
            for x in range(2):
                w=N/N.sum();t=1-np.prod(1-declared,axis=1)
                radius=w@t+sum(sorted(w*(1-t),reverse=True)[:k])+w@rad
                center=w@p[:,x,:]
                pool=np.clip(np.column_stack([center-radius,center+radius]),0,1)
                rank=np.column_stack([np.sort(per[:,:,x,0],axis=0)[::-1][k],np.sort(per[:,:,x,1],axis=0)[k]])
                inter=np.column_stack([np.maximum(pool[:,0],rank[:,0]),np.minimum(pool[:,1],rank[:,1])])
                h=math.sqrt(math.log(2*E/c["alpha"])/(2*N.sum()))
                naive=np.clip(np.column_stack([center-h,center+h]),0,1)
                for key,box in [("naive",naive),("pooled",pool),("rank",rank),("intersection",inter)]:
                    a=tight(box);close(a,F[key][x][g])
                    if key=="intersection":
                        # Check exact simplex component projections using LP.
                        if valid(box):
                            for j in range(n+1):
                                v=np.eye(n+1)[j]
                                opts=dict(A_eq=[np.ones(n+1)],b_eq=[1.],bounds=box.tolist(),method="highs")
                                lo=linprog(v,**opts);hi=linprog(-v,**opts);lp_calls+=2
                                assert lo.success and hi.success
                                close(a[j],[lo.fun,-hi.fun])
                                max_lp_width=max(max_lp_width,float(-hi.fun-lo.fun))
    return dict(cases=len(data),checks=checks,lp_calls=lp_calls,max_absolute_error=worst,max_lp_width=max_lp_width,scope="independent reconstruction of source intervals, label mixture inversion and rank/pooled envelopes; simplex projections checked by LP, not aggregate decision metrics")
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
