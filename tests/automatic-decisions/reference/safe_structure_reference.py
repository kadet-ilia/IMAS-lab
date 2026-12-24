"""Independent E2.45 reference: SciPy CP, action tables, gates and paired NPV."""
import json, math, sys
from pathlib import Path
from functools import lru_cache
from itertools import product
import numpy as np
from scipy.stats import beta

@lru_cache(maxsize=200000)
def cp(k,n,a):
    if n==0:return 0.,1.
    l=0. if k==0 else float(beta.ppf(a,k,n-k+1))
    u=1. if k==n else float(beta.isf(a,k+1,n-k))
    return max(0.,l-1e-9),min(1.,u+1e-9)
def key(p):return json.dumps(p,separators=(",",":"))
def rawid(a):
    i=0
    for v in a:i=3*i+(0 if v is None else v+1)
    return i
def geometry(p,N):
    shapes=[(len(g)+1)*(len(g)+2)//2 for g in p]
    S=math.prod(shapes)
    delivered=np.array([sum(m for m,k in v) for v in product(*[[(m,k) for m in range(len(g)+1) for k in range(m+1)] for g in p])])
    mapping=[]
    for a in product((None,0,1),repeat=N):
        i=0
        for g,shape in zip(p,shapes):
            x=[a[j] for j in g if a[j] is not None];m=len(x);k=sum(x)
            i=i*shape+m*(m+1)//2+k
        mapping.append(i)
    return S,delivered,np.array(mapping)
def verify(folder):
    checks=0;worst=0.;runs=0;gates=0;events_count=0;commits=0;pair_checks=0;configurations=0
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float);assert a.shape==b.shape
        if not a.size:return
        z=float(np.max(np.abs(a-b)));checks+=a.size;worst=max(worst,z);assert np.isfinite(z) and z<=tol,(z,a,b)
    for f in sorted(Path(folder).glob("run-*.json")):
        v=json.loads(f.read_text(encoding="utf-8"));configurations+=1
        assert len(v["runs"])==2 and [r["unit"]["shift"] for r in v["runs"]]==[0,1]
        for r in v["runs"]:
            runs+=1;c=r["appliedModel"];N=sum(c["groups"]);T=c["steps"];pi=c["prior"];w=np.array([1-pi,pi]);delta=c["structSafeTV"]
            cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]],float);cap=min(c["c"],c["safeRiskCap"]);theta=c["f"]/(c["b"]+c["f"]-c["d"])
            ev=r["events"];assert len(ev)==T;events_count+=T
            assert all(e["t"]==t and e["reveal"]==t+max(1,c["delay"]) for t,e in enumerate(ev))
            raw=np.array([rawid(e["observed"]) for e in ev]);x=np.array([e["x"] for e in ev]);budget=r["budget"]
            K=c["structSafeMaxCandidates"];E=1+len(r["epochs"]);L=math.ceil(c["structEvidenceMax"]/c["structCheck"]);alpha=c["alpha"]/E
            ta=alpha/(2*K);vl=alpha/(4*6*K*L);pl=alpha/(4*2*K*L*2)
            close([E,L,K,alpha,ta,vl,pl],[budget[k] for k in ("epochs","looks","Kcap","alpha","trainAlpha","validationLevel","pairLevel")])
            def fit(m,rows):
                S,delivered,mp=geometry(m["p"],N);assert S==m["S"]
                n=np.zeros((2,S),dtype=int)
                for e in rows:n[e["x"],mp[rawid(e["observed"])]]+=1
                close(n,m["counts"]);close(n.sum(axis=1),m["M"]);a=ta/(4*S);close(a,m["level"]);close(ta,m["alpha"])
                box=np.array([[cp(int(k),int(n[x].sum()),a) for k in n[x]] for x in range(2)])
                lo=np.clip(box[:,:,0]-delta,0,1);hi=np.clip(box[:,:,1]+delta,0,1)
                dl=pi*lo[1]+(1-pi)*hi[0];dh=pi*hi[1]+(1-pi)*lo[0]
                l=np.divide(pi*lo[1],dl,out=np.zeros(S),where=dl>0);h=np.divide(pi*hi[1],dh,out=np.ones(S),where=dh>0)
                act=np.full(S,2);act[(h<theta)&(c["b"]*h<=cap)&c["safeAction0"]]=0
                act[(l>theta)&(c["f"]+(c["d"]-c["f"])*l<=cap)&c["safeAction1"]&(delivered>=c["safeMinDelivered"])]=1
                if min(n.sum(axis=1))<2:act[:]=2
                assert act.tolist()==m["actions"] and act[mp].tolist()==m["rawActions"]
                return act[mp]
            def gate(act,rows,z):
                nonlocal gates
                H=np.zeros((2,3),int)
                for e in rows:H[e["x"],act[rawid(e["observed"])]]+=1
                close(H,z["H"]);close(vl,z["level"]);M=H.sum(axis=1);has=set(act)
                fn=min(1.,cp(int(H[1,0]),int(M[1]),vl)[1]+delta) if 0 in has else 0.
                fp=min(1.,cp(int(H[0,1]),int(M[0]),vl)[1]+delta) if 1 in has else 0.
                cv=1. if 2 not in has else 0. if has=={2} else float(w@np.array([max(0.,cp(int(H[j,:2].sum()),int(M[j]),vl)[0]-delta) for j in range(2)]))
                rr=[]
                for j in range(2):
                    a=cost[j,list(has)];mn,mx=a.min(),a.max()
                    rr.append(min(mx,H[j]@cost[j]/M[j]+(mx-mn)*(math.sqrt(math.log(1/vl)/(2*M[j]))+delta)) if M[j] else mx)
                risk=float(w@rr);good=has!={2} and min(M)>=2 and fn<=c["safeFN"] and fp<=c["safeFP"] and cv>=c["safeCoverage"] and risk<=c["structSafeRiskLimit"]
                close([fn,fp,cv,risk],[z[k] for k in ("fnUpper","fpUpper","coverageLower","riskUpper")]);close(rr,z["classRisk"]);assert good==z["feasible"];gates+=1
                return good
            def op(p):return c["structSafeCommCost"]*len(p)+c["structSafeCompCost"]*sum((len(g)+1)*(len(g)+2)//2 for g in p)+c["structEconomyGroupCost"]*len(p)
            def distance(a,b):
                aa={i:j for j,g in enumerate(a) for i in g};bb={i:j for j,g in enumerate(b) for i in g}
                return sum((aa[i]==aa[j])!=(bb[i]==bb[j]) for i in range(N) for j in range(i+1,N))/math.comb(N,2)
            ini=r["initialEvidence"];ia=fit(ini["model"],ini["train"]);ig=gate(ia,ini["validation"],ini["gate"]);base=ia if ig else np.full_like(ia,2)
            epoch_models={0:{key(ini["model"]["p"]):base}}
            for e in r["epochs"]:
                if not e["models"]:continue
                train=[ev[t] for t in e["trainTimes"]];assert all(t["audited"] and t["reveal"]<=e["freeze"] and e["start"]+c["structBlock"]<=t["t"]<e["start"]+2*c["structBlock"] for t in train)
                assert len(e["models"])<=K
                em={key(m["p"]):fit(m,train) for m in e["models"]};assert len(em)==len(e["models"]);epoch_models[e["epoch"]]=em
                for g in e["checks"]:
                    assert g["n"]<=c["structEvidenceMax"] and (g["n"]%c["structCheck"]==0 or g["final"])
                    rows=[ev[t] for t in g["validationTimes"]]
                    assert [q["t"] for q in rows]==[t for t in range(e["validationStart"],e["validationStart"]+g["n"]) if ev[t]["audited"] and ev[t]["reveal"]<=g["t"]]
                    assert set(e["trainTimes"]).isdisjoint(g["validationTimes"])
                    for z in g["gates"]:gate(em[key(z["p"])],rows,z)
                    for d in g["decisions"]:
                        q=next(z for z in g["gates"] if key(z["p"])==d["selected"])
                        assert d["feasible"]==q["feasible"]
                        active=json.loads(e["baseline"][d["policy"]]);front=[]
                        elig=[z for z in g["gates"] if z["feasible"]]
                        def vector(z):
                            o=z["operating"]
                            return np.array([z["riskUpper"],1-z["coverageLower"],z["dependence"],o["communication"],o["computation"],o["groups"],distance(active,z["p"])])
                        for z in elig:
                            a=vector(z)
                            if not any(q is not z and np.all(vector(q)<=a+1e-12) and np.any(vector(q)<a-1e-12) for q in elig):front.append(key(z["p"]))
                        assert d["front"]==front
                        if d["comparison"]:assert d["selected"] in front and d["comparison"]["accepted"]
            for pr in r["proposals"]:
                e=next(z for z in r["epochs"] if z["epoch"]==pr["epoch"]);g=next(z for z in e["checks"] if z["t"]==pr["t"]);em=epoch_models[e["epoch"]]
                old=em[e["baseline"][4]];rows=[ev[t] for t in g["validationTimes"]]
                for z in pr["comparisons"]:
                    pair_checks+=1;aa=np.full_like(old,2) if z["baselineFallback"] else old;bb=em[key(z["p"])]
                    bounds=[]
                    for j in range(2):
                        v=cost[j,aa]-cost[j,bb];lo=float(v.min());hi=float(v.max());width=hi-lo
                        q=np.array([v[rawid(row["observed"])] for row in rows if row["x"]==j]);n=len(q);st=z["stats"][j]
                        assert n==st["n"];close([lo,hi],st["range"])
                        h=width*math.sqrt(math.log(4/pl)/(2*n)) if n else width
                        b=math.sqrt(2*np.var(q,ddof=1)*math.log(8/pl)/n)+7*width*math.log(8/pl)/(3*(n-1)) if n>1 else None
                        rad=min(h,b) if b is not None else h
                        lower=max(lo,float(q.mean())-rad-width*delta) if n else lo;upper=min(hi,float(q.mean())+rad+width*delta) if n else hi
                        close([h,rad,width*delta,lower,upper],[st[k] for k in ("hoeffding","radius","bias","lower","upper")])
                        if n:close(q.mean(),st["mean"])
                        if b is not None:close([b,np.var(q,ddof=1)],[st["bernstein"],st["variance"]])
                        bounds.append([lower,upper])
                    low,high=w@np.array(bounds);A=sum(c["structEconomyDiscount"]**j for j in range(z["horizon"]))
                    charge=c["structReconf"]*distance(json.loads(e["baseline"][4]),z["p"])+c["structEconomyFixedCost"]+c["structEconomySearchCost"]+len(rows)*c["structAuditCost"]
                    saving=op(json.loads(e["baseline"][4]))-op(z["p"]);l=A*(low+saving)-charge;h=A*(high+saving)-charge
                    close([pl,low,high,A,charge,saving,l,h],[z[k] for k in ("level","lower","upper","annuity","charge","operatingGain","lowerNPV","upperNPV")],1e-6)
                    assert z["accepted"]==(low>=-c["structEconomyRiskIncrease"] and l>c["structEconomyMinNPV"])
            A=np.array([e["actions"] for e in ev]);expected=np.full_like(A,2);expected[:,0]=base[raw]
            for z in r["commits"]:
                commits+=1;j=z["policy"];start,end=z["start"],z["endExclusive"];assert 0<=start<end<=T and end-start<=min(c["structPaybackHorizon"],c["structEconomyStableHorizon"])
                m=epoch_models[z["epoch"]][z["partition"]]
                expected[start:end,j]=m[raw[start:end]]
                if z["comparison"]:
                    e=next(v for v in r["epochs"] if v["epoch"]==z["epoch"]);old=epoch_models[z["epoch"]][e["baseline"][j]];old=np.full_like(old,2) if z["comparison"]["baselineFallback"] else old
                    v=cost[x[start:end],old[raw[start:end]]]-cost[x[start:end],m[raw[start:end]]]+z["comparison"]["operatingGain"]
                    close(float(v@np.power(c["structEconomyDiscount"],np.arange(len(v)))-z["comparison"]["charge"]),z["realizedNPV"],1e-6)
            assert np.array_equal(A,expected)
            for j,z in enumerate(r["summary"]):
                decision=float(cost[x,A[:,j]].sum());operating=sum(op(json.loads(e["partitions"][j])) for e in ev);switch=sum(u["charge"] for u in r["updates"] if u["policy"]==j)
                audit=sum(e["audited"] for e in ev)*c["structAuditCost"] if j else 0;search=sum(bool(e["models"]) for e in r["epochs"])*c["structEconomySearchCost"] if j>=2 else 0
                close([decision/T,operating,switch,audit,search,(decision+operating+switch+audit+search)/T,float(np.mean(A[:,j]!=2))],[z[k] for k in ("decisionLoss","operatingCost","reconfCost","auditCost","searchCost","loss","coverage")],1e-6)
                if np.any(x==1):close(np.mean(A[x==1,j]==0),z["fn"])
                if np.any(x==0):close(np.mean(A[x==0,j]==1),z["fp"])
    assert runs>0 and gates>0
    return dict(configurations=configurations,runs=runs,events=events_count,gates=gates,commits=commits,pair_checks=pair_checks,numeric_checks=checks,max_absolute_error=worst,scope="Independent CP, grouped actions, constraints, Pareto, paired NPV, chronology, decisions and accounting; not a replay of generator or proof of stationarity.")
if __name__=="__main__":print(json.dumps(verify(sys.argv[1]),indent=2))
