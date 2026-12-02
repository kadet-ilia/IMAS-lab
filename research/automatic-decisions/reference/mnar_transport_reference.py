"""Independent SciPy verification of joint partial-identification LPs.
Reconstructs the constraints from raw counts and declared delivery parameters.
No JS code, no replication of the JS random-number generator.
"""
import json
import math
import sys
import numpy as np
from scipy.optimize import linprog
from scipy.stats import binom

def verify(data):
    checks=0
    worst=0.
    lp_calls=0
    compared=0
    skipped=0

    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        err=abs(float(a)-float(b))
        checks+=1
        worst=max(worst,err)
        if not math.isfinite(err) or err>tol:
            raise AssertionError((a,b,err,tol))

    def bern_range(n,k,l,u):
        if k<0 or k>n:
            return [0.,0.]
        if n==0:
            return [1.,1.]
        return [min(binom.pmf(k,n,l),binom.pmf(k,n,u)),
                max(binom.pmf(k,n,l),binom.pmf(k,n,u),binom.pmf(k,n,np.clip(k/n,l,u)))]

    for e in data:
        c=e["config"]
        groups=c["groups"]
        E=2*sum((n+1)*(n+2)//2+(n+1)*(2 if c["mnarAuditN"] else 1) for n in groups)
        rs=math.sqrt(math.log(2*E/c["alpha"])/(2*c["m"]))
        ra=math.sqrt(math.log(2*E/c["alpha"])/(2*c["mnarAuditN"])) if c["mnarAuditN"] else 1.
        close(rs,e["sourceRadius"]);close(ra,e["auditRadius"]);assert E==e["events"]
        for x in range(2):
            for g,n in enumerate(groups):
                pairs=[(m,k) for m in range(n+1) for k in range(m+1)]
                S=len(pairs);hist=np.array(e["hist"][x][g]);audit=np.array(e["audit"][x][g])
                I=e["inputs"][x][g];F=e["fits"][x][g]
                assert hist.sum()==c["m"] and audit.sum()==c["mnarAuditN"]
                observed=np.clip(np.column_stack([hist/c["m"]-rs,hist/c["m"]+rs]),0,1)
                forced=np.array([hist[pairs.index((n,j))] for j in range(n+1)])
                possible=np.array([sum(v for v,(m,k) in zip(hist,pairs) if k<=j and m-k<=n-j) for j in range(n+1)])
                lower=np.clip(forced/c["m"]-rs,0,1);upper=np.clip(possible/c["m"]+rs,0,1)
                if c["mnarAuditN"]:
                    lower=np.maximum(lower,np.clip(audit/c["mnarAuditN"]-ra,0,1))
                    upper=np.minimum(upper,np.clip(audit/c["mnarAuditN"]+ra,0,1))
                for u,v in zip(observed.ravel(),np.array(I["observed"]).ravel()):close(u,v)
                for u,v in zip(lower,I["lower"]):close(u,v)
                for u,v in zip(upper,I["upper"]):close(u,v)
                envelope=np.zeros((S,n+1,2))
                for i,(m,k) in enumerate(pairs):
                    for j in range(n+1):
                        a=bern_range(j,k,c["mnarPositiveLow"],c["mnarPositiveHigh"])
                        b=bern_range(n-j,m-k,c["mnarNegativeLow"],c["mnarNegativeHigh"])
                        envelope[i,j]=np.array(a)*np.array(b)
                for u,v in zip(envelope.ravel(),np.array(I["envelope"]).ravel()):close(u,v)
                if not F["compatible"]:
                    skipped+=1
                    assert F["lp"]==[[0,1]]*S
                    continue
                cells=[(j,i) for i,(m,k) in enumerate(pairs) for j in range(n+1) if k<=j and m-k<=n-j]
                K=len(cells);D=2*K+S
                A=[];b=[];eq=[];beq=[]
                def row():return np.zeros(D)
                def between(v,l,u):
                    A.extend([v,-v]);b.extend([u,-l])
                v=row();v[:K]=1;eq.append(v);beq.append(1.)
                v=row();v[K:2*K]=1;eq.append(v);beq.append(1.)
                for j in range(n+1):
                    ids=[i for i,(jj,_) in enumerate(cells) if j==jj]
                    v=row();v[ids]=1;between(v,lower[j],upper[j])
                    w=v.copy();w[np.array(ids)+K]=-1;eq.append(w);beq.append(0.)
                for i in range(S):
                    ids=[k for k,(_,ii) in enumerate(cells) if ii==i]
                    v=row();v[ids]=1;between(v,*observed[i])
                    w=-v;w[np.array(ids)+K]=1;w[2*K+i]=-1;A.append(w);b.append(0.)
                    w=v.copy();w[np.array(ids)+K]=-1;w[2*K+i]=-1;A.append(w);b.append(0.)
                v=row();v[2*K:]=1;A.append(v);b.append(2*c["mnarTransfer"])
                for k,(j,i) in enumerate(cells):
                    ids=[z for z,(jj,_) in enumerate(cells) if j==jj]
                    l,u=envelope[i,j]
                    v=row();v[ids]=-u;v[K+k]=1;A.append(v);b.append(0.)
                    v=row();v[ids]=l;v[K+k]=-1;A.append(v);b.append(0.)
                opts=dict(A_ub=A,b_ub=b,A_eq=eq,b_eq=beq,bounds=[(0,1)]*D,method="highs")
                for pr in F["probes"]:
                    i=pr["i"];v=row();v[[K+k for k,(_,ii) in enumerate(cells) if ii==i]]=1
                    lo=linprog(v,**opts);hi=linprog(-v,**opts);lp_calls+=2
                    if not lo.success or not hi.success:
                        raise AssertionError((lo.message,hi.message))
                    l,u=float(lo.fun),float(-hi.fun)
                    # Nonoptimal numerical bounds can be looser, but not inward.
                    assert pr["raw"][0]<=l+5e-8 and pr["raw"][1]>=u-5e-8
                    assert pr["result"][0]<=l+5e-8 and pr["result"][1]>=u-5e-8
                    if pr["accepted"][0]:close(pr["raw"][0],l,2e-7)
                    else:assert pr["raw"][0]==0
                    if pr["accepted"][1]:close(pr["raw"][1],u,2e-7)
                    else:assert pr["raw"][1]==1
                    compared+=1
                for l,u in F["lp"]:
                    assert -1e-10<=l<=u<=1+1e-10
    return dict(cases=len(data),checks=checks,lp_calls=lp_calls,compared_probes=compared,skipped_incompatible_groups=skipped,max_absolute_error=worst,
                scope="Independent reconstruction of confidence bounds, MNAR delivery kernel envelope and LP probes; not full independent enumeration of all aggregate metrics.")

if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
