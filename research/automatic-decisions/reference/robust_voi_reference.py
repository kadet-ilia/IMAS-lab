"""Independent E2.46 reference. Reconstructs event counts, CP, DP and fixed-TV
risk by a different exact finite method. No JS or RNG."""
import json, math, sys
from pathlib import Path
from functools import lru_cache
from itertools import product
import numpy as np
from scipy.stats import beta
from scipy.optimize import linprog
from scipy.sparse import eye, hstack, vstack, csr_matrix

@lru_cache(maxsize=200000)
def cp(k,n,a):
    l=0. if k==0 else float(beta.ppf(a,k,n-k+1))
    u=1. if k==n else float(beta.isf(a,k+1,n-k))
    return max(0.,l-1e-9),min(1.,u+1e-9)
def digits(i,b,n):return tuple(i//b**j%b for j in range(n))
def extreme(v,l,h,maximum=True):
    # All vertices of a 3-dimensional box intersected by the simplex.
    values=[]
    for free in range(3):
        others=[j for j in range(3) if j!=free]
        for bits in product([0,1],repeat=2):
            p=np.zeros(3)
            for k,b in zip(others,bits):p[k]=h[k] if b else l[k]
            p[free]=1-p.sum()
            if l[free]-1e-9<=p[free]<=h[free]+1e-9:values.append(float(p@v))
    assert values,(l,h)
    return (max(values) if maximum else min(values))
def tv_integral(p,v,r,maximum=True):
    # Quantile integral of removed probability mass, then put it at
    # maximal value. Equivalent to optimizing over TV; no JS mass loop.
    if not maximum:return -tv_integral(p,-v,r,True)
    order=np.argsort(v,kind="stable");a=p[order];z=v[order]
    # Even if the radius exceeds mass outside the top level, adding and
    # removing equal top-valued mass has zero effect.
    start=np.r_[0,np.cumsum(a)[:-1]]
    removed=np.minimum(a,np.maximum(0,r-start))
    return float(p@v+np.dot(removed,z[-1]-z))
def tv_lp(p,v,r):
    n=len(p);I=eye(n,format="csr");Z=csr_matrix((1,n))
    A=vstack([hstack([I,-I]),hstack([-I,-I]),hstack([Z,csr_matrix(np.ones((1,n)))])],format="csr")
    eq=hstack([csr_matrix(np.ones((1,n))),Z],format="csr")
    z=linprog(np.r_[-v,np.zeros(n)],A_ub=A,b_ub=np.r_[p,-p,2*r],A_eq=eq,b_eq=[1.],bounds=(0,None),method="highs")
    assert z.success,z.message
    return -z.fun

def verify(folder):
    checks=0;worst=0.;runs=0;lp_checks=0;states_checked=0;configurations=0
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float);assert a.shape==b.shape,(a.shape,b.shape)
        if not a.size:return
        z=float(np.max(np.abs(a-b)));checks+=a.size;worst=max(worst,z);assert np.isfinite(z) and z<=tol,(z,a,b)
    for f in sorted(Path(folder).glob("run-*.json")):
        row=json.loads(f.read_text(encoding="utf-8"));configurations+=1
        for r in row["runs"]:
            runs+=1;c=r["appliedModel"];A=c["sources"];N=len(A);S=3**N;H=4**N;m=c["m"];pi=c["prior"];w=np.array([1-pi,pi]);delta=c["voiTV"]
            cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]],float);cap=min(c["c"],c["safetyRisk"],c["safeRiskCap"]);theta=c["f"]/(c["b"]+c["f"]-c["d"])
            counts=np.asarray(r["counts"]);hat=counts/m;truth=np.asarray(r["truth"]);stress=np.asarray(r["stress"]);close(hat,r["hat"]);close(truth.sum(axis=1),[1,1]);close(stress.sum(axis=1),[1,1])
            alpha=c["alpha"]/(8*H);stat=min(1.,math.sqrt((S*math.log(2)+math.log(4/c["alpha"]))/(2*m)));radius=min(1.,stat+delta)
            close([alpha,stat,radius],[r["level"],r["statTV"],r["radius"]])
            full=np.array([digits(i,3,N) for i in range(S)]);hist=np.array([digits(i,4,N) for i in range(H)])
            match=np.all((hist[:,None,:]==0)|(hist[:,None,:]==full[None,:,:]+1),axis=2)
            n=counts@match.T;nom=w@n/m
            boxes=np.empty((2,H,2))
            for x in range(2):
                for i,k in enumerate(n[x]):
                    l,h=cp(int(k),m,alpha)
                    boxes[x,i]=[1,1] if i==0 else [max(0,k/m-radius,l-delta),min(1,k/m+radius,h+delta)]
            mass=np.einsum("x,xij->ij",w,boxes)
            lo=np.divide(pi*boxes[1,:,0],pi*boxes[1,:,0]+(1-pi)*boxes[0,:,1],out=np.zeros(H),where=pi*boxes[1,:,0]+(1-pi)*boxes[0,:,1]>0)
            hi=np.divide(pi*boxes[1,:,1],pi*boxes[1,:,1]+(1-pi)*boxes[0,:,0],out=np.ones(H),where=pi*boxes[1,:,1]+(1-pi)*boxes[0,:,0]>0)
            delivered=((hist==1)|(hist==2)).sum(axis=1);stop=np.full(H,2)
            stop[(hi<theta)&(c["b"]*hi<=cap)&c["safeAction0"]]=0
            stop[(lo>theta)&(c["f"]+(c["d"]-c["f"])*lo<=cap)&c["safeAction1"]&(delivered>=c["safeMinDelivered"])]=1
            L=np.where(stop==0,c["b"]*lo,np.where(stop==1,c["f"]+(c["d"]-c["f"])*hi,c["c"]))
            U=np.where(stop==0,c["b"]*hi,np.where(stop==1,c["f"]+(c["d"]-c["f"])*lo,c["c"]))
            post=np.divide(pi*n[1]/m,nom,out=np.full(H,pi),where=nom>0);nomstop=(1-post)*cost[0,stop]+post*cost[1,stop]
            for i,s in enumerate(r["states"]):
                close(n[:,i],s["n"]);close(boxes[:,i],s["box"]);close(mass[i],s["mass"]);close([lo[i],hi[i],L[i],U[i],nomstop[i]],[s[k] for k in ("lo","hi","stopLower","stopUpper","stopNominal")]);assert s["stop"]==stop[i]
            states_checked+=H
            def qbox(i,j):
                ix=[i+(y+1)*4**j for y in range(3)];b=mass[ix];l=[];h=[]
                for k in range(3):
                    other=[g for g in range(3) if g!=k];d=b[k,0]+b[other,1].sum();e=b[k,1]+b[other,0].sum()
                    l.append(max(0,b[k,0]/d if d else 0,b[k,0]/mass[i,1] if mass[i,1] else 0))
                    h.append(min(1,b[k,1]/e if e else 1,b[k,1]/mass[i,0] if mass[i,0] else 1))
                if any(a>b+1e-10 for a,b in zip(l,h)) or sum(l)>1+1e-10 or sum(h)<1-1e-10:l,h=[0]*3,[1]*3
                p=nom[ix]/nom[i] if nom[i]>0 else np.ones(3)/3
                return ix,np.array(l),np.array(h),p
            querycost=np.array([v["cost"]+c["waitCost"]*v["delay"] for v in A])
            def allowed(i):
                seen=hist[i]!=0;time=sum(A[j]["delay"] for j in range(N) if seen[j]);units=sum(A[j]["units"] for j in range(N) if seen[j])
                return [j for j in range(N) if not seen[j] and seen.sum()<c["queryBudget"] and time+A[j]["delay"]<=c["voiTime"] and units+A[j]["units"]<=c["voiUnits"]]
            bymode={}
            for p in r["policies"]:
                mode=p["mode"];nodes=p["nodes"];robust=mode.endswith("robust");cyclic=mode.startswith("cyclic")
                @lru_cache(None)
                def dp(i):
                    val=U[i] if robust else nomstop[i];jbest=None
                    avail=[] if mode in ("stop","escalate") else allowed(i)
                    if cyclic:avail=avail[:1]
                    for j in avail:
                        ix,l,h,prob=qbox(i,j);v=np.array([dp(k)[0] for k in ix])
                        zz=querycost[j]+(extreme(v,l,h)+1e-10*max(1.,max(abs(v))) if robust else prob@v)
                        if zz<val-1e-9:val=zz;jbest=j
                    return float(val),jbest
                @lru_cache(None)
                def bound(i,maximum):
                    if mode=="escalate":return c["c"]
                    j=nodes[i]["query"]
                    if j is None:return U[i] if maximum else L[i]
                    ix,l,h,_=qbox(i,j);v=np.array([bound(k,maximum) for k in ix])
                    return querycost[j]+extreme(v,l,h,maximum)+(1 if maximum else -1)*1e-10*max(1.,max(abs(v)))
                for i,z in enumerate(nodes):
                    if z is None or mode=="escalate":continue
                    val,j=dp(i);close(val,z["value"]);assert j==z["query"],(mode,i,j,z["query"])
                    assert z["action"]==(int(stop[i]) if j is None else None)
                close([bound(0,True),bound(0,False)],[p["rectangularUpper"],p["rectangularLower"]])
                for o in p["rootOptions"]:
                    ix,l,h,prob=qbox(0,o["query"]);close(l,o["lo"]);close(h,o["hi"]);close(prob,o["p"])
                    vv=np.array([bound(k,True) for k in ix]);uu=querycost[o["query"]]+extreme(vv,l,h)+1e-10*max(1.,max(abs(vv)))
                    close([uu,U[0]-uu,L[0]-uu],[o["queryUpper"],o["minimaxVOI"],o["uniformVOILower"]])
                acts=[];charges=[];terminal=[];queries=[];times=[];units=[]
                for k,a in enumerate(full):
                    i=0;js=[]
                    while nodes[i]["query"] is not None:
                        j=nodes[i]["query"];assert j in allowed(i) and j not in js;js.append(j);i+=(int(a[j])+1)*4**j
                    act=nodes[i]["action"];price=float(querycost[js].sum());t=sum(A[j]["delay"] for j in js);u=sum(A[j]["units"] for j in js)
                    z=p["results"][k];assert z["action"]==act and z["id"]==i and z["queried"]==js
                    close([len(js),t,u,price],[z[k] for k in ("queries","time","units","cost")])
                    acts.append(act);charges.append(price);terminal.append(i);queries.append(len(js));times.append(t);units.append(u)
                acts=np.array(acts);charges=np.array(charges);value=cost[:,acts]+charges;auto=(acts!=2).astype(float)
                fixed=float(w@np.array([tv_integral(hat[x],value[x],radius) for x in range(2)]))
                lower=float(w@np.array([tv_integral(hat[x],value[x],radius,False) for x in range(2)]))
                fn=tv_integral(hat[1],(acts==0).astype(float),radius);fp=tv_integral(hat[0],(acts==1).astype(float),radius);cv=float(w@np.array([tv_integral(hat[x],auto,radius,False) for x in range(2)]))
                close([fixed,lower,fn,fp,cv],[p[k] for k in ("fixedUpper","fixedLower","fnUpper","fpUpper","coverageLower")])
                if r["rep"]==0 and mode=="active_robust":
                    for x in range(2):close(tv_lp(hat[x],value[x],radius),tv_integral(hat[x],value[x],radius));lp_checks+=1
                eligible=c["voiGlobal"]!="class_errors" or fn<=c["safeFN"]+1e-10 and fp<=c["safeFP"]+1e-10
                assert p["eligible"]==eligible
                for P,label in [(hat,"nominal"),(truth,"actual"),(stress,"stressed")]:
                    z=p[label];close([float(w@np.sum(P*value,axis=1)),float(w@np.sum(P*auto,axis=1)),float(P[1]@(acts==0)),float(P[0]@(acts==1)),float(w@np.array([P[x]@queries for x in range(2)])),float(w@np.array([P[x]@times for x in range(2)])),float(w@np.array([P[x]@units for x in range(2)]))],[z[k] for k in ("loss","coverage","fn","fp","queries","delay","units")])
                bymode[mode]=p
            selected=bymode[r["selected"]];assert selected["eligible"] and all(selected["fixedUpper"]<=p["fixedUpper"]+1e-8 for p in bymode.values() if p["eligible"])
            assert bymode["active_robust"]["rectangularUpper"]<=bymode["cyclic_robust"]["rectangularUpper"]+1e-8
            for P,label in [(truth,"nominalAudit"),(stress,"stressAudit")]:
                tv=np.abs(P-hat).sum(axis=1)/2;mm=P@match.T
                contained=bool(np.all(mm>=boxes[:,:,0]-1e-9)&np.all(mm<=boxes[:,:,1]+1e-9))
                close(tv,r[label]["tv"]);assert r[label]["eventContained"]==contained and r[label]["tvContained"]==bool(np.all(tv<=radius+1e-9))
    assert runs>0
    return dict(configurations=configurations,runs=runs,states_checked=states_checked,lp_checks=lp_checks,numeric_checks=checks,max_absolute_error=worst)
if __name__=="__main__":print(json.dumps(verify(sys.argv[1]),indent=2))
