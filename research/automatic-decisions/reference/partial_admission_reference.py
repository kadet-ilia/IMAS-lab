"""Independent SciPy verification of partial-admission certificates and chronology.
Does not reproduce the simulation RNG or assert stationarity after a change.
"""
import json
import math
import sys
from pathlib import Path
from itertools import product
import numpy as np
from sequential_admission_reference import cp, feature_matrix, replay_guard

def verify(folder,expected_trajectories=48,expected_events=1440000,replay_every=1,expected_runs=144):
    checks=0;worst=0.;gates=0;successful=0;events_count=0;guards=0;matched={};runs=0
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float)
        assert a.shape==b.shape
        if not a.size:return
        e=float(np.max(np.abs(a-b)));checks+=a.size;worst=max(worst,e)
        assert math.isfinite(e) and e<=tol,(e,a,b)
    for file in sorted(Path(folder).glob("run-*.json")):
        r=json.loads(file.read_text(encoding="utf-8"));c=r["appliedModel"];H=c["steps"];runs+=1
        S=math.prod((n+1)*(n+2)//2 for n in c["groups"]);pi=c["prior"];N=c["admissionPartialN"]
        mode=c["admissionResponse"];method=c["admissionPartialMethod"]
        ea=c["alpha"]/c["admissionAttempts"];ga=c["alarmAlpha"]/c["admissionAttempts"]
        obs=list(product(*[[(m,k) for m in range(n+1) for k in range(m+1)] for n in c["groups"]]))
        events=r["events"];assert len(events)==H
        close(r["epochAlpha"],ea);close(r["guardAlpha"],ga)
        sig=[(v["x"],v["i"],v["audited"],v["reveal"]) for v in events]
        key=(r["i"],r["unit"]["shift"])
        if key in matched:assert matched[key]==sig
        else:matched[key]=sig
        transitions=r["transitions"];attempts={v["epoch"]:v for v in r["attempts"]}
        assert len(attempts)<=c["admissionAttempts"]
        starts={v["epoch"]:v["t"] for v in transitions if v["phase"]=="train"}
        gs={v["epoch"]:v for v in r["partialGates"] if v["feasible"]};ends={v["epoch"]:v for v in r["partialEnds"]}
        assert len(gs)==sum(v["feasible"] for v in r["partialGates"]) and len(ends)==len(r["partialEnds"])
        J=c.get("admissionPartialLooks",1);first=c["admissionPartialN"];last=c["admissionTrain"]
        schedule=c.get("admissionPartialSchedule","linear");D=J-1
        sizes=list(dict.fromkeys(first if J==1 else first+math.ceil((last-first)*(j*j if schedule=="early" else 2*D*j-j*j if schedule=="late" else j)/(D if schedule=="linear" else D*D)) for j in range(J)))
        seen={};passed=set()
        assert set(gs)==set(ends)
        if mode!="staged":assert not r["partialGates"] and not ends
        for g in r["partialGates"]:
            epoch=g["epoch"];look=seen.get(epoch,0)+1
            assert epoch not in passed and look<=len(sizes)
            seen[epoch]=look
            assert g.get("look",1)==look and g.get("maxLooks",1)==len(sizes)
            N=sizes[look-1];part_alpha=ea/3/len(sizes)
            gates+=1;assert epoch>1;close(g["alpha"],part_alpha)
            assert g["N"]==N
            old=attempts[epoch-1]["validation"]["selected"]
            assert old is not None and g["previous"]==old["actions"]
            kept=[i for i,a in enumerate(g["previous"]) if a==1 and c["safeAction1"] and sum(m for m,k in obs[i])>=c["safeMinDelivered"]]
            K=len(kept);assert K==g["K"]
            ordered=sorted(kept,key=lambda i:(-sum(k for m,k in obs[i]),sum(m-k for m,k in obs[i]),i))
            regions=list(dict.fromkeys([tuple(sorted(ordered[:j+1])) for j in range(K)]+[(i,) for i in ordered])) if method=="events" else []
            level=part_alpha/(4*K+(3*len(regions) if method=="events" else 1) or 1)
            close(level,g["level"])
            counts=np.zeros((2,S),dtype=int)
            for x,ids in enumerate(g["trainTimes"]):
                assert len(ids)==N and ids==sorted(set(ids))
                for i in ids:
                    v=events[i];assert v["x"]==x and v["audited"] and starts[epoch]<=i and v["reveal"]<=g["at"]
                    counts[x,v["i"]]+=1
                eligible=[v["t"] for v in events if v["x"]==x and v["audited"] and starts[epoch]<=v["t"] and v["reveal"]<=g["at"]]
                assert ids==eligible[:N]
                if epoch in attempts:assert ids==attempts[epoch]["trainTimes"][x][:N]
            close(counts,g["counts"])
            assert [v["i"] for v in g["boxes"]]==kept
            boxes={};safe=[];cap=min(c["c"],c["safeRiskCap"]);s=c["b"]+c["f"]-c["d"]
            for z in g["boxes"]:
                i=z["i"];b=[cp(int(counts[x,i]),N,level) for x in range(2)];boxes[i]=b;close(b,z["box"])
                (l0,h0),(l1,h1)=b
                lo=pi*l1/(pi*l1+(1-pi)*h0);hi=pi*h1/(pi*h1+(1-pi)*l0)
                risk=c["f"]-(c["f"]-c["d"])*lo;regret=max(0,c["f"]-s*lo)
                close([lo,hi,risk,regret],[z["lo"],z["hi"],z["riskUpper"],z["regretUpper"]])
                good=risk<=cap and regret<=c["admissionRegret"]
                assert z["retained"]==good
                if good:safe.append(i)
            def mix(v):return (1-pi)*v[0]+pi*v[1]
            eb={}
            assert [tuple(z["ids"]) for z in g["eventBounds"]]==regions
            for z in g["eventBounds"]:
                ids=tuple(z["ids"]);b=[cp(int(counts[x,list(ids)].sum()),N,level) for x in range(2)]
                eb[ids]=(b[0][1],mix([v[0] for v in b]));close(eb[ids],[z["fpUpper"],z["coverageLower"]])
            oldfp=0 if not K else eb[tuple(kept)][0] if method=="events" else cp(int(counts[0,kept].sum()),N,level)[1]
            close(oldfp,g["oldFP"])
            candidates=[safe]+[list(ids) for ids in regions if set(ids)<=set(safe)]
            assert [z["ids"] for z in g["options"]]==candidates
            opts=[]
            for ids,z in zip(candidates,g["options"]):
                cellfp=min(1.,sum(boxes[i][0][1] for i in ids));cellcv=min(1.,sum(mix([v[0] for v in boxes[i]]) for i in ids))
                fp=min([oldfp,cellfp]+[b[0] for E,b in eb.items() if set(ids)<=set(E)]) if ids else 0
                cv=max([cellcv]+[b[1] for E,b in eb.items() if set(E)<=set(ids)]) if ids else 0
                nominal=bool(ids) and fp<=c["safeFP"] and cv>=c["admissionPartialCoverage"]
                close([cellfp,cellcv,fp,cv],[z["cellFP"],z["cellCoverage"],z["fpUpper"],z["coverageLower"]])
                initial=c.get("admissionPartialDrift0",0);rate=c.get("admissionPartialDriftRate",0)
                def forecast(h):
                    delta=min(1.,initial+rate*(h-1))
                    if not ids:return False,[delta,0.,0.,0.,0.]
                    fpu=min(1.,fp+delta);cvl=max(0.,cv-delta)
                    pl=[]
                    for i in ids:
                        l=max(0.,boxes[i][1][0]-delta);u=min(1.,boxes[i][0][1]+delta)
                        den=pi*l+(1-pi)*u;pl.append(pi*l/den if den>0 else 0.)
                    low=min(pl);risk=c["f"]+(c["d"]-c["f"])*low;regret=max(0.,c["f"]-s*low)
                    valid=nominal and fpu<=c["safeFP"] and cvl>=c["admissionPartialCoverage"] and risk<=cap and regret<=c["admissionRegret"]
                    return valid,[delta,fpu,cvl,risk,regret]
                # Independent integer enumeration of the lifetime, not binary search.
                ttl=0
                for h in range(1,c["admissionPartialTTL"]+1):
                    if not forecast(h)[0]:break
                    ttl=h
                bounds=forecast(max(1,ttl))[1]
                volume=sum(max(0.,cv-min(1.,initial+rate*j)) for j in range(ttl))
                good=nominal and ttl>0
                assert z["feasible"]==good
                if "ttl" in z:
                    assert z["ttl"]==ttl and z["nominalFeasible"]==nominal
                    close(bounds,[z[k] for k in ("driftBudget","forecastFPUpper","forecastCoverageLower","forecastRiskUpper","forecastRegretUpper")])
                    close(volume,z["certifiedVolume"])
                opts.append((ids,fp,cv,good,volume,ttl,bounds,nominal))
            eligible=sorted([z for z in opts if z[3]],key=lambda z:(-z[4],-z[2],z[1],-len(z[0])))
            ids,fp,cv,good,volume,ttl,bounds,nominal=eligible[0] if eligible else opts[0]
            if "ttl" in g:
                assert g["ttl"]==ttl and g["nominalFeasible"]==nominal
                close(bounds,[g[k] for k in ("driftBudget","forecastFPUpper","forecastCoverageLower","forecastRiskUpper","forecastRegretUpper")])
                close(volume,g["certifiedVolume"])
            assert g["selected"]==ids and g["actions"]==[1 if i in ids else 2 for i in range(S)] and g["feasible"]==good
            close([0,fp,cv],[g["fnUpper"],g["fpUpper"],g["coverageLower"]])
            if good:
                passed.add(epoch);successful+=1;z=ends[epoch];assert z["from"]==g["at"] and g["at"]<=z["t"]<=g["at"]+ttl
                if z["reason"]=="expiry":assert z["t"]==g["at"]+ttl
                close(z["guard"]["featureAlpha"],ga/(4*len(sizes)));close(z["guard"]["capAlpha"],ga/(8*len(sizes)))
                assert z["guard"]["paired"] is None and z["guard"]["swap"] is None
                # Check the independent sequential guard on its precise active interval.
                f,keys,_=feature_matrix(c);alarm=None
                if z["reason"].startswith("partial_alarm:"):
                    alarm=next(a for a in r["alarms"] if a["epoch"]==epoch and a["t"]==z["t"] and a["feature"].startswith("partial:")).copy()
                    alarm["feature"]=alarm["feature"].removeprefix("partial:")
                limit=z["t"] if z["reason"]=="full_gate" or alarm else z["t"]-1
                ev=[v for v in events if v["audited"] and v["reveal"]<=limit]
                if (runs-1)%replay_every==0:
                    replay_guard({**c,"admissionValidation":N},{"epoch":epoch,"at":g["at"],"validationHist":g["counts"],"validation":{"selected":{"actions":g["actions"]}}},ev,alarm,f,keys,ga/(2*len(sizes)))
                    guards+=1
            else:assert not (epoch in ends and ends[epoch]["from"]==g["at"])
        for epoch,a in attempts.items():
            budget=ea/(3 if mode=="staged" and epoch>1 else 2)
            close(a["fit"]["alpha"],budget);close(a["validation"]["alpha"],budget)
            if not a["initial"]:
                train=set(a["trainTimes"][0]+a["trainTimes"][1]);valid=set(a["valTimes"][0]+a["valTimes"][1])
                assert train.isdisjoint(valid)
                assert max(events[i]["reveal"] for i in train)<=min(valid)
        A=np.zeros((2,3),dtype=int);revoked=0;partial=0
        for v in events:
            events_count+=1;t=v["t"];epoch=v["epoch"];x=v["x"];i=v["i"]
            g=gs.get(epoch);z=ends.get(epoch)
            part=bool(g and z and g["at"]<=t<z["t"])
            assert v["partialActive"]==part
            if part:
                a=g["actions"][i];assert a!=0 and v["certificateStatus"]=="partial";partial+=1
            elif v["phase"]=="active":
                a=attempts[epoch]["validation"]["selected"]["actions"][i];assert v["certificateStatus"]=="nominal"
            else:
                a=2;assert v["certificateStatus"]=="withdrawn";revoked+=1
            assert v["actions"][2]==a
            A[x,a]+=1
        z=r["summary"][2];cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]])
        close([1-A[:,2].sum()/H,(A*cost).sum()/H,partial/H,revoked/H],[z["coverage"],z["loss"],z["partialCertified"],z["revoked"]])
        if A[1].sum():close(A[1,0]/A[1].sum(),z["fn"])
        if A[0].sum():close(A[0,1]/A[0].sum(),z["fp"])
    if expected_trajectories is not None:assert len(matched)==expected_trajectories
    if expected_events is not None:assert events_count==expected_events
    if expected_runs is not None:assert runs==expected_runs
    assert runs>0
    return {"runs":runs,"input_trajectories":len(matched),"events":events_count,"partial_gates":gates,"successful_gates":successful,"guard_replays":guards,"numeric_checks":checks,"max_absolute_error":worst,"scope":"Independent CP, simultaneous cell/event bounds, fixed candidate family, audit chronology, partial guard and action/metric reconstruction. Not a field safety guarantee."}
if __name__=="__main__":
    print(json.dumps(verify(sys.argv[1]),indent=2))
