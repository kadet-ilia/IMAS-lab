"""Independent LP verification of E2.39 calibration and likelihood probes.

Uses complete source counts and fixed observed kernels; no JS or RNG.
The hierarchy is an outer interval, not a joint constrained LP optimum.
"""
import json
import math
import sys
import itertools
import numpy as np
from scipy.optimize import linprog

def verify(data):
    nchecks = 0
    worst = 0.
    lp_calls = 0

    def close(a,b,tol=3e-8):
        nonlocal nchecks,worst
        err=abs(float(a)-float(b))
        nchecks+=1
        worst=max(worst,err)
        if not math.isfinite(err) or err>tol:
            raise AssertionError((a,b,err,tol))

    def radius(k,n,a):
        return min(1.,math.sqrt((k*math.log(2)+math.log(1/a))/(2*n))) if n else 1.

    def tv_lp(h,q,r):
        nonlocal lp_calls
        h=np.array(h,dtype=float);q=np.array(q,dtype=float)
        k=len(q)
        if np.ptp(h)<1e-14:
            return [float(h.min()),float(h.max())]
        I=np.eye(k); Z=np.zeros(k); ones=np.ones(k)
        A=np.vstack([np.hstack([I,-I]),np.hstack([-I,-I]),np.r_[Z,ones]])
        b=np.r_[q,-q,2*r]
        E=np.r_[ones,Z][None,:]
        opts=dict(A_ub=A,b_ub=b,A_eq=E,b_eq=[1.],bounds=[(0,1)]*k+[(0,None)]*k,method="highs")
        lo=linprog(np.r_[h,Z],**opts);hi=linprog(np.r_[-h,Z],**opts)
        lp_calls+=2
        if not lo.success or not hi.success:raise AssertionError((lo.message,hi.message))
        return [float(lo.fun),float(-hi.fun)]

    def posterior(A,pi):
        l0,u0=A[0];l1,u1=A[1]
        a=pi*l1;b=(1-pi)*u0;c=pi*u1;d=(1-pi)*l0
        return [a/(a+b) if a+b>0 else 0.,c/(c+d) if c+d>0 else 1.]

    for r in data:
        c=r["config"]; shape=[n+1 for n in c["groups"]];B=len(shape);K=math.prod(shape)
        states=list(itertools.product(*[range(n) for n in shape]))
        counts=np.array(r["counts"],dtype=int)
        assert counts.shape==(2,2,K)
        a=c["alpha"]/(4*(1+2*B));joint_r=radius(K,c["m"],c["alpha"]/4)
        fits=[]
        centers=[]
        for x in range(2):
            N=counts[x].sum(axis=1);assert N.sum()==c["m"]
            L=r["fit"][x];close(L["alphaPerRow"],a,1e-14);close(L["weightRadius"],radius(2,int(N.sum()),a))
            w=N/N.sum();laws=[];rs=[]
            for z in range(2):
                close(w[z],L["weights"][z]);rr=[];qq=[]
                for g,k in enumerate(shape):
                    h=np.bincount([j[g] for j in states],weights=counts[x,z],minlength=k)
                    q=h/N[z] if N[z] else np.ones(k)/k
                    rad=radius(k,int(N[z]),a)
                    close(rad,L["radii"][z][g])
                    for u,v in zip(q,L["laws"][z][g]):close(u,v)
                    rr.append(rad);qq.append(q)
                rs.append(rr);laws.append(qq)
            fits.append((w,radius(2,int(N.sum()),a),laws,rs))
            centers.append(counts[x].sum(axis=0)/c["m"])
            close(r["joint"][x]["radius"],joint_r)
        s=0. if c["hierShiftBound"]==0 else min(1.,c["hierShiftBound"]+2*c["hierResidualBound"])
        close(s,r["shiftTransfer"])
        for pr in r["probes"]:
            H=pr["H"];h=[math.prod(H[g][j] for g,j in enumerate(js)) for js in states]
            for u,v in zip(h,pr["h"]):close(u,v)
            small=min(h);big=max(h);osc=big-small
            A=[];D=[]
            for x in range(2):
                joint=tv_lp(h,centers[x],min(1.,joint_r+(s if x else 0.)))
                w,wr,laws,rs=fits[x]
                if osc==0:
                    hier=[small,big]
                else:
                    bounds=[]
                    for z in range(2):
                        parts=[tv_lp(H[g],laws[z][g],min(1.,rs[z][g]+(c["hierShiftBound"] if x and g==0 else 0.))) for g in range(B)]
                        bounds.append([max(small,math.prod(p[0] for p in parts)-c["hierResidualBound"]*osc),min(big,math.prod(p[1] for p in parts)+c["hierResidualBound"]*osc)])
                    hier=[max(small,tv_lp([b[0] for b in bounds],w,wr)[0]),min(big,tv_lp([b[1] for b in bounds],w,wr)[1])]
                for key,val in [("A",joint),("B",hier)]:
                    for u,v in zip(pr[key][x],val):close(u,v)
                A.append(joint);D.append(hier)
            # Check the exact intersection of the exported conservative intervals.
            I=[]
            for x in range(2):
                l=max(pr["A"][x][0],pr["B"][x][0]);u=min(pr["A"][x][1],pr["B"][x][1])
                I.append([l,u] if l<=u else [small,big])
                for v,w in zip(I[x],pr["I"][x]):close(v,w)
            for k,interval in enumerate([pr["A"],pr["B"],pr["I"]]):
                for u,v in zip(posterior(interval,c["prior"]),pr["posterior"][k]):close(u,v)
            if r["scope"] and r["fitIncluded"] and r["jointIncluded"]:
                for x in range(2):
                    assert pr["I"][x][0]-1e-8<=pr["p"][x]<=pr["I"][x][1]+1e-8
    return dict(cases=len(data),checks=nchecks,lp_calls=lp_calls,max_absolute_error=worst,scope="independent reconstruction of audited regimes and TV bounds; LP probes, not full independent exact enumeration of campaign metrics")

if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
