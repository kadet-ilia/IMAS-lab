"""Independent reconstruction of strict-grid gates, without JS or generator.
Input: JSON array of runs, single run or folder containing run-*.json.
Validates the mathematical gate, not the stationarity of the trajectory.
"""
import json
import math
import sys
from pathlib import Path
import numpy as np
from sequential_admission_reference import cp, actions, feature_matrix

def verify(data):
    n_gates=0; n_checks=0; max_error=0.
    def close(a,b,tol=5e-8):
        nonlocal n_checks,max_error
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float)
        assert a.shape==b.shape
        if not a.size:return
        err=float(np.max(np.abs(a-b)))
        assert np.isfinite(err) and err<=tol,(err,a,b)
        max_error=max(max_error,err);n_checks+=a.size
    for run in data:
        c=run["appliedModel"]
        if c.get("admissionFullFamily")!="strict_grid":continue
        N=c["admissionTrain"];V=c["admissionValidation"];pi=c["prior"]
        _,_,delivered=feature_matrix(c);S=len(delivered)
        weights=np.array([1-pi,pi]);cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]])
        for attempt in run["attempts"]:
            n_gates+=1;fit=attempt["fit"];validation=attempt["validation"]
            budget=c["alpha"]/c["admissionAttempts"]/(3 if c["admissionResponse"]=="staged" and attempt["epoch"]>1 else 2)
            close([fit["alpha"],validation["alpha"],fit["level"]],[budget,budget,budget/(4*S)])
            counts=np.asarray(fit["counts"],dtype=int);val=np.asarray(attempt["validationHist"],dtype=int)
            assert counts.shape==val.shape==(2,S)
            assert (counts.sum(axis=1)==N).all() and (val.sum(axis=1)==V).all()
            boxes=np.array([[cp(int(k),N,budget/(4*S)) for k in row] for row in counts]);close(boxes,fit["boxes"])
            intervals=[]
            for (l0,h0),(l1,h1) in zip(boxes[0],boxes[1]):
                intervals.append([0,1] if h0==h1==0 else [1,1] if h0==0 else [0,0] if h1==0 else [pi*l1/(pi*l1+(1-pi)*h0),pi*h1/(pi*h1+(1-pi)*l0)])
            close(intervals,fit["intervals"])
            strict=actions(c,intervals,delivered,None)
            orders=[];sizes=[]
            for a in range(2):
                wrong=1-a;cap=c["safeFN" if a==0 else "safeFP"]
                order=sorted([i for i in range(S) if strict[i]==a],key=lambda i:((counts[wrong,i]+.5)/((1-pi)*(counts[0,i]+.5)+pi*(counts[1,i]+.5)),i))
                orders.append(order);k=0;total=0.
                for i in order:
                    total+=counts[wrong,i]/N
                    if total<=cap:k+=1
                    else:break
                sizes.append(sorted({0,math.ceil(len(order)/2),k,len(order)}))
            family={}
            for n0 in sizes[0]:
                for n1 in sizes[1]:
                    table=[2]*S
                    for i in orders[0][:n0]:table[i]=0
                    for i in orders[1][:n1]:table[i]=1
                    if all(a==2 for a in table):continue
                    name="strict" if [n0,n1]==list(map(len,orders)) else f"strict_grid_{n0}_{n1}"
                    family[tuple(table)]=name
            if not family:family[tuple(strict)]="strict"
            assert [(tuple(q["actions"]),q["name"]) for q in fit["candidates"]]==list(family.items())
            assert all(q["tol"] is None for q in fit["candidates"])
            di=fit["strictDiagnostic"];assert di["orders"]==orders and di["sizes"]==sizes
            ok=np.array(strict)!=2;assert di["eligibleStates"]==int(ok.sum())
            class_upper=np.clip(np.minimum(boxes[:,ok,1].sum(axis=1),1-boxes[:,~ok,0].sum(axis=1)),0,1)
            eligible_upper=float(weights@class_upper)
            close(class_upper,di["classUpper"]);close(eligible_upper,di["coverageUpper"])
            K=len(family);level=budget/(10*K);close(level,validation["level"])
            assert len(validation["candidates"])==K
            zero=cp(0,V,level)[1];one=cp(V,V,level)[0];calc=[]
            for (table,name),z in zip(family.items(),validation["candidates"]):
                assert list(table)==z["actions"] and name==z["name"]
                H=np.array([[val[x,np.array(table)==a].sum() for a in range(3)] for x in range(2)])
                close(H,z["H"])
                fn=cp(int(H[1,0]),V,level) if 0 in table else [0.,0.]
                fp=cp(int(H[0,1]),V,level) if 1 in table else [0.,0.]
                structural=all(a==2 for a in table);all_auto=2 not in table
                if structural:cv=[0.,0.]
                elif all_auto:cv=[1.,1.]
                else:cv=weights@np.array([cp(int(row[:2].sum()),V,level) for row in H])
                loss=c["c"] if structural else sum(weights[x]*min(cost[x].max(),H[x]@cost[x]/V+np.ptp(cost[x])*math.sqrt(math.log(1/level)/(2*V))+1e-12) for x in range(2))
                close([fn[0],fn[1],fp[0],fp[1],cv[0],cv[1],loss,zero,one],[z[k] for k in ("fnLower","fnUpper","fpLower","fpUpper","coverageLower","coverageUpper","lossUpper","zeroErrorUpper","allSuccessLower")])
                feasible=not structural and fn[1]<=c["safeFN"] and fp[1]<=c["safeFP"] and cv[0]>=c["safeCoverage"]
                excluded=structural or fn[0]>c["safeFN"] or fp[0]>c["safeFP"] or cv[1]<c["safeCoverage"]
                limited=not structural and ((0 in table and zero>c["safeFN"]) or (1 in table and zero>c["safeFP"]) or (not all_auto and one<c["safeCoverage"]))
                status="certified" if feasible else "excluded" if excluded else "sample_limited" if limited else "unresolved"
                assert (z["feasible"],z["populationExcluded"],z["sampleLimited"],z["status"])==(feasible,excluded,limited,status)
                calc.append(z)
            ranked=sorted((z for z in calc if z["feasible"]),key=lambda z:(z["lossUpper"],-z["coverageLower"],z["name"]))
            selected=ranked[0] if ranked else None
            assert validation["selected"]==selected and attempt["selected"]==(selected["name"] if selected else None)
            d=validation["diagnosis"]
            status="certified" if selected else "eligible_region_too_small" if eligible_upper<c["safeCoverage"] else "finite_family_excluded" if all(z["populationExcluded"] for z in calc) else "sample_limited_or_excluded" if all(z["populationExcluded"] or z["sampleLimited"] for z in calc) else "unresolved"
            assert d["status"]==status
            close([eligible_upper,sum(z["feasible"] for z in calc),sum(z["populationExcluded"] for z in calc),sum(z["sampleLimited"] for z in calc),sum(z["status"]=="unresolved" for z in calc)],[d[k] for k in ("eligibleCoverageUpper","certified","excluded","sampleLimited","unresolved")])
            assert d["eligibleCoverageExcluded"]==(eligible_upper<c["safeCoverage"])
    assert n_gates>0,"No strict-grid gates supplied"
    return {"gates":n_gates,"numeric_checks":n_checks,"max_absolute_error":max_error,"scope":"strict-grid gates; no field certification, no assertion of stationarity"}
if __name__=="__main__":
    p=Path(sys.argv[1])
    if p.is_dir(): data=[json.loads(f.read_text(encoding="utf-8")) for f in sorted(p.glob("run-*.json"))]
    else:
        data=json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data,dict):data=[data]
    print(json.dumps(verify(data),indent=2))
