"""Independent E2.49 NumPy reference. Given calibration counts, reconstruct
L1 envelopes and observed laws, enumerate complete finite support, replay
pilot and final histograms, confidence intervals, MSE and selected proposals.
Does not execute JavaScript or reconstruct the calibration PRNG."""
import json,sys,math
from pathlib import Path
import numpy as np
from itertools import product

METRICS=["fn","fp","loss","abstain"]
def comb(n,k):return math.comb(n,k) if 0<=k<=n else 0
def binom(n,k,p):return comb(n,k)*p**k*(1-p)**(n-k) if 0<=k<=n else 0.
def mix(n,u,r):
    q=np.array([(1-r)*binom(n,k,u) for k in range(n+1)])
    q[0]+=r*(1-u);q[-1]+=r*u
    return q/q.sum()
def extrem(h,q,r):
    # To maximize, transfer mass into highest-value cells from low cells.
    # Alternative one-target construction: other maximal cells need not move.
    h=np.asarray(h);q=np.asarray(q);k=int(np.argmax(h))
    budget=min(r/2,1-q[k]);out=float(h@q)
    for i in np.argsort(h,kind="stable"):
        if h[i]>=h[k] or budget<=0:break
        d=min(budget,q[i]);out+=d*(h[k]-h[i]);budget-=d
    return out
def reconstruct(c,counts):
    B=len(c["groups"]);lo=[[],[]];hi=[[],[]];Q=[[],[]]
    for g,n in enumerate(c["groups"]):
        pairs=[(m,k) for m in range(n+1) for k in range(m+1)]
        H=np.array([[comb(j,k)*comb(n-j,m-k)/comb(n,m) for j in range(n+1)] for m,k in pairs])
        eta=c["eta"];drop=c["drop"];stress=c["stress"];T=[]
        for i,(m,k) in enumerate(pairs):
            if stress=="mnar":
                pp=(1-drop)*(1-eta)+.35*eta;pn=(1-drop)*(1-eta)+.75*eta
                T.append([binom(j,k,pp)*binom(n-j,m-k,pn) for j in range(n+1)])
            else:
                h=(1-eta)*H[i]+eta*np.array([k==min(m,j) for j in range(n+1)]) if stress=="biasedMask" else H[i]
                T.append(binom(n,m,1-drop)*h)
        T=np.asarray(T)
        radius=min(2,math.sqrt(2/c["m"]*math.log((2**(n+1)-2)*2*B/c["alpha"])))
        for x in range(2):
            assert sum(counts[x][g])==c["m"]
            q=np.array(counts[x][g])/c["m"]
            lo[x].append(np.clip([-extrem(-h,q,radius) for h in H],0,1))
            hi[x].append(np.clip([extrem(h,q,radius) for h in H],0,1))
            u=c["u"][x][g]
            if stress=="drift" and x==1 and g==0:u=(1-eta)*u+.45*eta
            p=T@mix(n,u,c["rho"][g]*c["rhoScale"])
            Q[x].append(p/p.sum())
    shape=tuple(len(a) for a in Q[0]);ix=np.indices(shape).reshape(B,-1).T
    def prod(row):return np.prod([a[ix[:,g]] for g,a in enumerate(row)],axis=0)
    p=c["prior"];u0=(1-p)*prod(hi[0]);u1=p*prod(hi[1]);l0=(1-p)*prod(lo[0]);l1=p*prod(lo[1])
    lower=np.divide(l1,l1+u0,out=np.zeros(len(ix)),where=(l1+u0)>0)
    upper=np.divide(u1,u1+l0,out=np.ones(len(ix)),where=(u1+l0)>0)
    lower[(u0==0)&(u1>0)]=1;upper[(u0==0)&(u1>0)]=1
    lower[(u1==0)&(u0>0)]=0;upper[(u1==0)&(u0>0)]=0
    theta=c["f"]/(c["b"]+c["f"]-c["d"])
    a=np.where((upper<theta)&(c["b"]*upper<=c["c"]),0,np.where((lower>theta)&(c["f"]+(c["d"]-c["f"])*lower<=c["c"]),1,2))
    A=[[],[]]
    for x in range(2):
        for g,q in enumerate(Q[x]):
            t=q*np.exp(c["mrTilt"]*np.clip(np.log(np.maximum(1e-300,Q[1-x][g]))-np.log(np.maximum(1e-300,q)),-8,8))
            A[x].append(t/t.sum())
    R=np.array([.5*prod(q) for q in Q]);tilt=np.array([prod(v) for v in A])
    tr=np.divide(tilt,R,out=np.zeros_like(R),where=R>0)
    L=max(c["b"],c["f"],c["d"],c["c"]);G=np.zeros((2,len(ix),4))
    G[1,:,0]=2*(a==0);G[0,:,1]=2*(a==1)
    for x in range(2):
        pi=p if x else 1-p
        loss=np.where(a==2,c["c"],np.where(a==0,c["b"]*x,c["d"] if x else c["f"]))
        G[x,:,2]=2*pi*loss/L;G[x,:,3]=2*pi*(a==2)
    return Q,A,R,tr,G,L,shape
def ratio(c,plan,tr):
    if plan.get("direct"):return np.broadcast_to(np.array([2*(1-c["prior"]),2*c["prior"]])[:,None],tr.shape)
    return plan["r"]+np.array([plan["p"],plan["f"]])[:,None]*tr
def intervals(m,v,n,bound,alpha):
    p=max(0,min(1,m/bound));log=math.log(2/alpha)
    h=bound*math.sqrt(log/(2*n));eb=math.sqrt(2*v*math.log(4/alpha)/n)+7*bound*math.log(4/alpha)/(3*(n-1));target=log/n
    def kl(q):
        return (0 if p==0 else p*math.log(p/q))+(0 if p==1 else (1-p)*math.log((1-p)/(1-q)))
    if p==0:lo=0
    elif p==1:lo=math.exp(-target)
    else:
        a,b=0.,p
        for _ in range(60):
            q=(a+b)/2
            if kl(q)>target:a=q
            else:b=q
        lo=a
    if p==1:hi=1
    elif p==0:hi=-math.expm1(-target)
    else:
        a,b=p,1.
        for _ in range(60):
            q=(a+b)/2
            if q>=1 or kl(q)>target:b=q
            else:a=q
        hi=b
    def clip(a,b):
        a,b=max(0,a),min(1,b)
        return [a,b] if a<=b else [0,1]
    H=clip(m-h,m+h);E=clip(m-eb,m+eb);C=clip(bound*lo,bound*hi)
    return {"hoeffding":H,"bernstein":E,"chernoff":C,"combined":clip(max(H[0],E[0],C[0]),min(H[1],E[1],C[1]))}

def verify(folder):
    checks=0;worst=0.;configs=0;units=0;method_runs=0;observed_states=0;audit_draws=0;pilot_candidates=0;coverage_failures=0
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float);assert a.shape==b.shape,(a.shape,b.shape)
        if not a.size:return
        z=float(np.max(np.abs(a-b)));scale=max(1.,float(np.max(np.abs(b))))
        checks+=a.size;worst=max(worst,z);assert np.isfinite(z) and z<=tol*scale,(z,a,b)
    for file in sorted(Path(folder).glob("run-*.json")):
        row=json.loads(file.read_text(encoding="utf-8"));configs+=1
        for rep,r in enumerate(row["records"]):
            units+=1;c=r["appliedModel"];Q,A,R,tr,G,L,shape=reconstruct(c,r["counts"]);S=R.shape[1];observed_states+=S
            for x in range(2):
                for g in range(len(shape)):close(Q[x][g],r["model"]["q"][x][g]);close(A[x][g],r["model"]["alt"][x][g])
            close(L,r["model"]["L"]);close(R.sum(),1)
            truth=np.sum(R[:,:,None]*G,axis=(0,1));close(truth,r["truth"]["truth"]);close(R.sum(),r["truth"]["mass"])
            def histogram(h,n):
                nonlocal audit_draws
                arr=np.array(h,dtype=int);assert arr.ndim==2 and arr.shape[1]==len(shape)+2
                x=arr[:,0];ix=np.ravel_multi_index(tuple(arr[:,1:-1].T),shape);freq=arr[:,-1];assert np.all(freq>0) and freq.sum()==n and np.all(R[x,ix]>0)
                audit_draws+=int(freq.sum());return x,ix,freq
            pil=r["pilot"];x,ix,freq=histogram(pil["hist"],pil["N"]);q0=ratio(c,pil["proposal"],tr)[x,ix];g=G[x,ix]
            means=np.sum(freq[:,None]*g/q0[:,None],axis=0)/pil["N"];close(means,pil["means"])
            Gs=c["mrGrid"];delta=c["mrDefensive"]
            grid=[{"id":k,"r":1-f-p,"f":f,"p":p} for k,(f,p) in enumerate(((1-delta)*i/Gs,(1-delta)*j/Gs) for i in range(Gs+1) for j in range(Gs-i+1))]
            second=[]
            for plan,s in zip(grid,pil["rows"]):
                pilot_candidates+=1;close([plan[k] for k in ("id","r","f","p")],[s["plan"][k] for k in ("id","r","f","p")])
                qq=ratio(c,plan,tr)[x,ix]
                v=np.sum(freq[:,None]*g*g/(q0*qq)[:,None],axis=0)/pil["N"];second.append(v);close(v,s["second"])
            second=np.asarray(second);active=second[0]>0;assert list(active)==pil["active"]
            rel=np.divide(second,second[0],out=np.zeros_like(second),where=active)
            for i,s in enumerate(pil["rows"]):
                assert [z is not None for z in s["relative"]]==list(active)
                close(rel[i,active],[z for z in s["relative"] if z is not None])
                if np.any(active):close([rel[i,active].max(),rel[i,active].mean()],[s["worst"],s["total"]])
                else:assert s["worst"] is None and s["total"] is None
            def pick(values,allowed):
                best=allowed[0]
                for i in allowed:
                    if values[i]<values[best]-1e-12:best=i
                return best
            expected=[pick(rel[:,0],[i for i,p in enumerate(grid) if p["p"]==0]) if active[0] else 0,pick(rel[:,1],[i for i,p in enumerate(grid) if p["f"]==0]) if active[1] else 0,pick(rel[:,active].max(axis=1),list(range(len(grid)))) if np.any(active) else 0,pick(rel[:,active].mean(axis=1),list(range(len(grid)))) if np.any(active) else 0]
            assert expected==[p["id"] for p in pil["selected"]],(expected,pil["selected"])
            alpha=c["mcAlpha"]/(c["reps"]*6*4*3);close(alpha,r["alphaPerInterval"])
            for k,(s,audit) in enumerate(zip(r["summary"],r["audits"])):
                method_runs+=1;n=audit["N"];plan=audit["plan"]
                assert plan==s["plan"] and n==s["N"] and n+s["pilotN"]==c["mcN"] and s["totalGroupDraws"]==c["mcN"]*len(shape)
                assert plan==pil["selected"][k-2] if k>=2 else (plan.get("direct")==True if k==0 else plan["r"]==1)
                q=ratio(c,plan,tr);close(np.sum(R*q),1)
                moments=np.sum(R[:,:,None]*G*G/q[:,:,None],axis=(0,1));var=np.maximum(0,moments-truth**2)
                close(moments,r["truth"]["moments"][k]);close(var,r["truth"]["variance"][k])
                x,ix,freq=histogram(audit["hist"],n);z=G[x,ix]/q[x,ix,None]
                w=2*np.where(x==1,c["prior"],1-c["prior"])/q[x,ix]
                sw=freq@w;sw2=freq@(w*w);close([sw/n,sw*sw/sw2,w.max()],[s["meanWeight"],s["ess"],s["maxWeight"]])
                close([sum(freq[G[x,ix,0]>0]),sum(freq[G[x,ix,1]>0])],[s["fnEvents"],s["fpEvents"]])
                b=np.array([1/c["prior"],1/(1-c["prior"]),1,1]) if plan.get("direct") else np.array([2,2,2*max(c["prior"],1-c["prior"]),2*max(c["prior"],1-c["prior"])])/plan["r"]
                close(b,audit["bounds"]);assert np.all(z>=0) and np.all(z<=b*(1+1e-9))
                sums=freq@z;ss=freq@(z*z);close(sums,audit["sum"]);close(ss,audit["sumSquares"])
                mean=sums/n;samplevar=np.maximum(0,(ss-sums*sums/n)/(n-1))
                for j,metric in enumerate(METRICS):
                    t=r["trace"][k*4+j];assert t["metric"]==metric and t["kind"]==k
                    scale=L if metric=="loss" else 1.;I=intervals(mean[j],samplevar[j],n,b[j],alpha);ci=I["combined"];expected=[mean[j]*scale,math.sqrt(samplevar[j]/n)*scale,ci[0]*scale,ci[1]*scale,(ci[1]-ci[0])*scale,b[j]*scale,truth[j]*scale,var[j]*scale**2,var[j]/n*scale**2,((mean[j]-truth[j])*scale)**2]
                    close(expected,[t[key] for key in ("estimate","SE","low","high","width","bound","exact","exactVariance","exactMSE","squaredError")])
                    for typ,v in I.items():close(np.array(v)*scale,t["intervals"][typ])
                    covered=bool(ci[0]<=truth[j]+1e-10 and ci[1]>=truth[j]-1e-10)
                    assert covered==t["covered"]
                    coverage_failures+=int(not covered)
                close([1-s["abstain"],1-s["abstainHigh"],1-s["abstainLow"],1-truth[3]],[s["coverage"],s["coverageLow"],s["coverageHigh"],s["exactCoverage"]])
    assert configs>0
    return dict(configurations=configs,units=units,method_runs=method_runs,observed_states=observed_states,audit_draws=audit_draws,pilot_candidates=pilot_candidates,numeric_checks=checks,coverage_failures=coverage_failures,max_absolute_error=worst)
if __name__=="__main__":print(json.dumps(verify(sys.argv[1]),indent=2))
