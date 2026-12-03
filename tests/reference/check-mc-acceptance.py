"""Independent Python/SciPy reference for classical E2 MC acceptance JSON."""
import argparse
import itertools
import json
import math
from bisect import bisect_left
from math import comb
import numpy as np
from scipy.optimize import linprog

def independent_mc(c, counts):
    ns, prior, s, m = c["groups"], c["prior"], c["scenario"], c["m"]
    p = c.get("scenarioParameters") or {}
    delivery = p.get("delivery", .95 if s <= 2 else .6)
    def binom(n, k, z):
        return comb(n,k)*z**k*(1-z)**(n-k) if 0 <= k <= n else 0
    def law(n,u,r,kind):
        if kind == "negative":
            return [max(0.,1-abs(k-n*u)) for k in range(n+1)]
        if kind == "beta" and 1e-8 < r < 1-1e-8 and 0 < u < 1:
            a,b=u*(1/r-1),(1-u)*(1/r-1)
            return [comb(n,k)*math.prod(a+i for i in range(k))*math.prod(b+i for i in range(n-k))/math.prod(a+b+i for i in range(n)) for k in range(n+1)]
        if kind == "beta":
            r=0 if r <= 1e-8 or u in (0,1) else 1
        return [(1-r)*binom(n,k,u)+r*((1-u)*(k==0)+u*(k==n)) for k in range(n+1)]
    pairs=[[(d,k) for d in range(n+1) for k in range(d+1)] for n in ns]
    def observation(n,d,k,j):
        if s==8:
            return binom(j,k,p.get("positiveDelivery",.35))*binom(n-j,d-k,p.get("negativeDelivery",.75))
        return binom(j,k,delivery)*binom(n-j,d-k,delivery)
    T=[np.array([[observation(n,d,k,j) for j in range(n+1)] for d,k in pp]) for n,pp in zip(ns,pairs)]
    q=[[law(n,c["u"][x][g],0 if s==1 else c["rho"][g],"negative" if s==6 else "beta" if s==5 else "mix") for g,n in enumerate(ns)] for x in range(2)]
    if s==4:
        q[1][0]=law(ns[0],p.get("shiftU",.45),p.get("shiftRho",.8),"mix")
    lows=[[],[]];highs=[[],[]]
    for x in range(2):
        for g,n in enumerate(ns):
            h=np.array(counts[x][g],dtype=float)/m; k=n+1
            r=min(2.,math.sqrt(2/m*math.log((2**k-2)*6/c["alpha"])))
            I=np.eye(k); A=np.vstack([np.hstack([I,-I]),np.hstack([-I,-I]),np.r_[np.zeros(k),np.ones(k)]])
            b=np.r_[h,-h,r]; Aeq=[np.r_[np.ones(k),np.zeros(k)]]
            def extrem(v):
                sol=linprog(np.r_[v,np.zeros(k)],A_ub=A,b_ub=b,A_eq=Aeq,b_eq=[1],bounds=(0,None),method="highs")
                if not sol.success:
                    raise RuntimeError(sol.message)
                return sol.fun
            H=[np.array([comb(j,k2)*comb(n-j,d-k2)/comb(n,d) if k2<=j and d-k2<=n-j else 0 for j in range(n+1)]) for d,k2 in pairs[g]]
            lows[x].append([max(0,extrem(hh)) for hh in H])
            highs[x].append([max(0,-extrem(-hh)) for hh in H])
    laws=[]
    for x in range(2):
        f=[T[g]@np.array(q[x][g]) for g in range(3)]
        P=np.einsum("i,j,k->ijk",*f)
        if s==7:
            weight=p.get("crossWeight",.2)
            F=[np.cumsum(a) for a in q[x]]
            cuts=sorted({0.,1.,*(min(1.,max(0.,float(v))) for a in F for v in a)})
            C=np.zeros_like(P)
            for a,b in zip(cuts,cuts[1:]):
                jj=[min(ns[g],bisect_left(F[g],(a+b)/2)) for g in range(3)]
                C+=(b-a)*np.einsum("i,j,k->ijk",*(T[g][:,j] for g,j in enumerate(jj)))
            P=(1-weight)*P+weight*C
        if abs(P.sum()-1)>1e-9:
            raise AssertionError("probability mass does not sum to one")
        laws.append(P)
    out={m:[0.,0.,0.,0.] for m in (6,7)}
    for ix in itertools.product(*(range(len(p)) for p in pairs)):
        a=prior*math.prod(lows[1][g][i] for g,i in enumerate(ix));b=(1-prior)*math.prod(highs[0][g][i] for g,i in enumerate(ix))
        l=a/(a+b) if a+b else 0
        a=prior*math.prod(highs[1][g][i] for g,i in enumerate(ix));b=(1-prior)*math.prod(lows[0][g][i] for g,i in enumerate(ix))
        u=a/(a+b) if a+b else 1
        th=c["f"]/(c["b"]+c["f"]-c["d"]); w0=c["b"]*u;w1=c["f"]+(c["d"]-c["f"])*l
        for method in (6,7):
            action=(0 if u<th and w0<=c["c"] else 1 if l>th and w1<=c["c"] else 2) if method==6 else (int(w1<w0) if min(w0,w1)<=c["c"] else 2)
            for x in (0,1):
                mass=(prior if x else 1-prior)*laws[x][ix]
                cost=c["c"] if action==2 else c["b"]*x if action==0 else c["d"] if x else c["f"]
                out[method][0]+=mass*(action!=2);out[method][1]+=mass*cost;out[method][2]+=mass*(x==1 and action==0);out[method][3]+=mass*(x==0 and action==1)
    return out

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("protocol")
    parser.add_argument("--all", action="store_true", help="verify every replicate; default first replicate per scenario")
    args=parser.parse_args()
    with open(args.protocol,encoding="utf-8") as f:
        protocol=json.load(f)
    keys=("coverage","loss","miss","false"); gaps=[]
    for item in protocol["records"]:
        if not args.all and item["unit"]["rep"]!=0:
            continue
        r=item["result"];actual=independent_mc(r["config"],r["counts"])
        gap=max(abs(v-r["exact"][str(m)][k]) for m in (6,7) for k,v in zip(keys,actual[m]))
        gaps.append(gap)
        print(f'S{item["unit"]["scenario"]} R{item["unit"]["rep"]+1}: {gap:.3e}')
    if not gaps or max(gaps)>1e-8:
        raise SystemExit("Independent reference failed")
    print(f"Verified {len(gaps)} calibrations; max absolute gap {max(gaps):.3e}")
if __name__=="__main__":
    main()
