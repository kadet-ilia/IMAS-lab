"""Independent SciPy/NumPy verification of E2.44.
Reconstructs calibration and validation bounds, action tables, chronological
gates, performance metrics and first sequential signals. No JS or RNG.
"""
import json
import math
import sys
import numpy as np
from scipy.stats import beta
from scipy.special import logsumexp

def cp(k,n,a):
    l=0. if k==0 else float(beta.ppf(a,k,n-k+1))
    u=1. if k==n else float(beta.isf(a,k+1,n-k))
    return max(0.,l-1e-9),min(1.,u+1e-9)

def actions(c,intervals,delivered,tol):
    out=[]
    cap=min(c["c"],c["safeRiskCap"]);s=c["b"]+c["f"]-c["d"];theta=c["f"]/s
    for (l,h),m in zip(intervals,delivered):
        r=[c["b"]*h,c["f"]-(c["f"]-c["d"])*l]
        if tol is None:
            a=0 if h<theta and r[0]<=cap else 1 if l>theta and r[1]<=cap else 2
        else:
            g=[max(0,s*h-c["f"]),max(0,c["f"]-s*l)]
            ok=[a for a in range(2) if r[a]<=cap and g[a]<=tol]
            a=min(ok,key=lambda a:(r[a],a)) if ok else 2
        if a==0 and not c["safeAction0"] or a==1 and (not c["safeAction1"] or m<c["safeMinDelivered"]):a=2
        out.append(a)
    return out

def feature_matrix(c):
    from itertools import product
    groups=c["groups"];pairs=[[(m,k) for m in range(n+1) for k in range(m+1)] for n in groups]
    obs=list(product(*pairs));F=[];keys=[]
    for o in obs:
        k=[a[1]/n for a,n in zip(o,groups)];m=[a[0]/n for a,n in zip(o,groups)]
        values=[];names=[]
        for g in range(len(groups)):
            names.extend(["k"+str(g),"m"+str(g),"k2"+str(g)]);values.extend([k[g],m[g],k[g]**2])
        for g in range(len(groups)):
            for j in range(g+1,len(groups)):
                names.append(f"pair{g}_{j}");values.append(k[g]*k[j])
        F.append(values);keys=names
    return np.column_stack([np.asarray(F),np.eye(len(obs))]),keys+["cell"+str(i) for i in range(len(obs))],[sum(m for m,k in o) for o in obs]

def replay_guard(c,a,events,alarm,features,keys,alpha,feature_alpha=None,stop=None,competing=None):
    # Reference feature bounds are fixed across policies. Replay starts only
    # after gate and uses audited labels in order of reveal.
    N=c["admissionValidation"];H=c["steps"];F=2*len(keys);fa=alpha/2 if feature_alpha is None else feature_alpha
    means=np.asarray(a["validationHist"])@features/N
    rad=math.sqrt(math.log(4*F/fa)/(2*N));lo=np.maximum(0,means-rad);hi=np.minimum(1,means+rad)
    bets=np.repeat([.25,.5,1,2,4,8],2);threshold=math.log(2*F/fa)
    logs=np.full((2,len(keys),12),-np.inf);caps=np.full((2,6),-np.inf);count=[0,0]
    p0=[c["safeFP"],c["safeFN"]];alts=np.array([p+(1-p)*np.array([.02,.05,.1,.25,.5,.9]) for p in p0])
    capthreshold=math.log(4/alpha);end=stop if stop is not None else alarm["t"] if alarm else H-1
    selected=a["validation"]["selected"]["actions"];logH=math.log(H)
    for v in events:
        if v["t"]<a["at"] or not v["audited"] or v["reveal"]>end:continue
        x=v["x"];i=v["i"];count[x]+=1;n=count[x]
        idle=math.log1p(-n/H) if n<H else -np.inf;hit=None
        z=int(selected[i]==(0 if x else 1))
        if p0[x]==0:
            if z:hit=f"x{x}:absolute_error_cap"
        elif p0[x]<1:
            factors=np.log(alts[x]/p0[x]) if z else np.log((1-alts[x])/(1-p0[x]))
            caps[x]=np.logaddexp(caps[x],-logH)+factors
            e=np.logaddexp(idle,logsumexp(caps[x])-math.log(6))
            if e>=capthreshold:hit=f"x{x}:absolute_error_cap"
        f=features[i]
        diff=np.empty((len(keys),12))
        diff[:,0::2]=(f-hi[x])[:,None];diff[:,1::2]=(lo[x]-f)[:,None]
        logs[x]=np.logaddexp(logs[x],-logH)+diff*bets-bets*bets/8
        es=np.logaddexp(idle,logsumexp(logs[x],axis=1)-math.log(12))
        indices=np.flatnonzero(es>=threshold)
        if hit is None and len(indices):hit=f"x{x}:"+keys[int(indices[0])]
        if hit is not None:
            assert alarm is not None and alarm["t"]==v["reveal"] and alarm["generated"]==v["t"] and alarm["feature"]==hit,(a["epoch"],alarm,hit,v["t"])
            return n
    assert alarm is None,(a["epoch"],alarm)
    return sum(count)

def verify(data):
    checks=0;worst=0.;gates=0;guard_epochs=0;signals=0;events_count=0;guards_replayed=0
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float);assert a.shape==b.shape
        e=float(np.max(np.abs(a-b)));checks+=a.size;worst=max(worst,e)
        if not math.isfinite(e) or e>tol:raise AssertionError((e,a,b))
    for r in data:
        c=r["appliedModel"];N=c["admissionTrain"];V=c["admissionValidation"];pi=c["prior"];H=c["steps"]
        cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]])
        features,keys,delivered=feature_matrix(c);S=len(delivered)
        ea=c["alpha"]/c["admissionAttempts"];ga=c["alarmAlpha"]/c["admissionAttempts"]
        close(r["epochAlpha"],ea);close(r["guardAlpha"],ga)
        events=r["events"];transitions=r["transitions"];alarms=r["alarms"];assert len(events)==H
        assert len(r["attempts"])<=c["admissionAttempts"]
        attempts={}
        for a in r["attempts"]:
            gates+=1;fit=a["fit"];validation=a["validation"];epoch=a["epoch"];attempts[epoch]=a
            close(a["alpha"],ea);close(fit["level"],ea/(8*S));close(validation["level"],ea/36)
            counts=np.asarray(fit["counts"]);vc=np.asarray(a["validationHist"])
            assert counts.shape==vc.shape==(2,S) and np.all(counts.sum(axis=1)==N) and np.all(vc.sum(axis=1)==V)
            box=np.array([[cp(int(k),N,ea/(8*S)) for k in row] for row in counts]);close(box,fit["boxes"])
            intervals=[]
            for l0,h0,l1,h1 in np.column_stack([box[0],box[1]]):
                intervals.append([0,1] if h0==h1==0 else [1,1] if h0==0 else [0,0] if h1==0 else [pi*l1/(pi*l1+(1-pi)*h0),pi*h1/(pi*h1+(1-pi)*l0)])
            close(intervals,fit["intervals"])
            for p in fit["candidates"]:
                assert p["actions"]==actions(c,fit["intervals"],delivered,p["tol"])
                z=next(v for v in validation["candidates"] if v["name"]==p["name"])
                assert z["actions"]==p["actions"]
                C=np.array([[int(sum(vc[x,i] for i,q in enumerate(p["actions"]) if q==j)) for j in range(3)] for x in range(2)])
                close(C,z["H"]);a0=ea/36;structural=all(v==2 for v in p["actions"])
                fn=0 if structural else cp(C[1,0],V,a0)[1];fp=0 if structural else cp(C[0,1],V,a0)[1]
                cv=0 if structural else sum(w*cp(C[x,:2].sum(),V,a0)[0] for x,w in enumerate([1-pi,pi]))
                loss=c["c"] if structural else sum(w*min(cost[x].max(),(C[x]@cost[x])/V+np.ptp(cost[x])*math.sqrt(math.log(1/a0)/(2*V))+1e-12) for x,w in enumerate([1-pi,pi]))
                close([fn,fp,cv,loss],[z["fnUpper"],z["fpUpper"],z["coverageLower"],z["lossUpper"]])
                assert z["feasible"]==(not structural and z["fnUpper"]<=c["safeFN"] and z["fpUpper"]<=c["safeFP"] and z["coverageLower"]>=c["safeCoverage"])
            eligible=sorted([v for v in validation["candidates"] if v["feasible"]],key=lambda v:(v["lossUpper"],-v["coverageLower"],v["name"]))
            assert a["selected"]==(eligible[0]["name"] if eligible else None)
            assert validation["selected"]==(eligible[0] if eligible else None)
            if not a["initial"]:
                train_start=next(z["t"] for z in transitions if z["epoch"]==epoch and z["phase"]=="train")
                val_start=next(z["t"] for z in transitions if z["epoch"]==epoch and z["phase"]=="validate")
                seen=set()
                for x in range(2):
                    for key,n,lo,hi,hist in [("trainTimes",N,train_start,val_start,counts),("valTimes",V,val_start,a["at"],vc)]:
                        ids=a[key][x];assert len(ids)==n and ids==sorted(set(ids))
                        assert not seen.intersection(ids);seen.update(ids)
                        hist2=np.zeros(S,dtype=int)
                        for i in ids:
                            v=events[i];assert v["t"]==i and v["audited"] and v["x"]==x and lo<=i and v["reveal"]<=hi
                            hist2[v["i"]]+=1
                        close(hist2,hist[x])
            if a["selected"] is not None:
                guard_epochs+=1;alarm=next((v for v in alarms if v["epoch"]==epoch),None)
                guards_replayed+=replay_guard(c,a,events,alarm,features,keys,ga);signals+=int(alarm is not None)
        first=alarms[0]["t"] if alarms else None
        tr=0;hist=np.zeros((3,2,3),dtype=int);post=np.zeros((3,2,3),dtype=int)
        for t,v in enumerate(events):
            events_count+=1;assert v["t"]==t
            while tr+1<len(transitions) and transitions[tr+1]["t"]<=t:tr+=1
            q=transitions[tr];assert (v["phase"],v["epoch"])==(q["phase"],q["epoch"])
            init=attempts[1]["validation"]["selected"];d0=init["actions"][v["i"]] if init else 2
            d1=2 if first is not None and t>=first else d0
            d2=attempts[v["epoch"]]["validation"]["selected"]["actions"][v["i"]] if v["phase"]=="active" else 2
            assert v["actions"]==[d0,d1,d2]
            assert v["reveal"]==(t+max(1,c["delay"]) if v["audited"] else None)
            for j,d in enumerate(v["actions"]):
                hist[j,v["x"],d]+=1
                if r["unit"]["shift"]>0 and t>=r["switchAt"]:post[j,v["x"],d]+=1
        for j,z in enumerate(r["summary"]):
            a=hist[j];n=a.sum(axis=1)
            close(z["coverage"],1-a[:,2].sum()/H);close(z["loss"],(a*cost).sum()/H)
            if n[1]:close(z["fn"],a[1,0]/n[1])
            if n[0]:close(z["fp"],a[0,1]/n[0])
            if post[j].sum():close(z["postLoss"],(post[j]*cost).sum()/post[j].sum())
            else:assert z["postLoss"] is None
            expected=0 if j==0 else sum(v["t"]>=first for v in events)/H if j==1 and first is not None else sum(v["phase"]!="active" for v in events)/H if j==2 else 0
            close(z["revoked"],expected)
    return {"runs":len(data),"gates":gates,"numeric_checks":checks,"max_absolute_error":worst,"events":events_count,"guard_epochs":guard_epochs,"signals_replayed":signals,"scope":"Independent SciPy CP and Hoeffding, action tables, histograms, delayed transitions, outcome metrics and NumPy log-domain first-signal replay. No independent reproduction of random generator, no field certification."}
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
