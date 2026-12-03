"""Independent finite joint-law certificate verification. SciPy CP and LP,
no JS, no reconstruction of random generator, conditional on exported data.
"""
import json,sys,math,itertools
from pathlib import Path
import numpy as np
from scipy.stats import beta
from scipy.optimize import linprog

def cp(k,n,a):
    return [max(0.,(0. if k==0 else beta.ppf(a,k,n-k+1))-1e-9),min(1.,(1. if k==n else beta.isf(a,k+1,n-k))+1e-9)]
def tighten(b):
    l,u=b.T
    valid=bool(np.all(l<=u) and l.sum()<=1+1e-12 and u.sum()>=1-1e-12)
    return valid,np.clip(np.column_stack([np.maximum(l,1-u.sum()+u)-1e-12,np.minimum(u,1-l.sum()+l)+1e-12]),0,1) if valid else np.tile([0.,1.],(len(l),1))
def source(c,e,alpha,close):
    inp=e["input"];f=e["fit"]["fit"]
    counts=np.asarray(inp["counts"],dtype=float)
    S,_,K=counts.shape;n=counts.sum(axis=2);p=counts/n[:,:,None]
    E=2*S*K;rad=np.sqrt(np.log(2*E/alpha)/(2*n));per=np.empty((S,K,2,2))
    close(rad,np.array(f["radii"])[:,:,0])
    declared=np.asarray([[a["e"],a["h"]] for a in inp["declared"]])
    for s,(err,h) in enumerate(declared):
        l=np.clip((np.maximum(0,p[s]-rad[s,:,None])-h)/(1-h),0,1)
        u=np.clip(np.minimum(1,p[s]+rad[s,:,None])/(1-h),0,1)
        vals=[]
        for a,b in itertools.product([0,err],repeat=2):
            for v,w in itertools.product([0,1],repeat=2):
                R=np.stack([(l,u)[v][0],(l,u)[w][1]])
                vals.append(np.linalg.solve(np.array([[1-a,a],[b,1-b]]),R).T)
        vals=np.asarray(vals);per[s]=np.clip(np.stack([vals.min(axis=0)-1e-12,vals.max(axis=0)+1e-12],axis=-1),0,1)
    close(per,np.array(f["perSource"])[:,0])
    k=c["sourceBadBudget"];out=[];compatible=True
    for x in range(2):
        weights=n[:,x]/n[:,x].sum();t=1-np.prod(1-declared,axis=1)
        radius=weights@t+sum(sorted(weights*(1-t),reverse=True)[:k])+weights@rad[:,x]
        center=weights@p[:,x]
        pool=np.clip(np.column_stack([center-radius,center+radius]),0,1)
        rank=np.column_stack([np.sort(per[:,:,x,0],axis=0)[::-1][k],np.sort(per[:,:,x,1],axis=0)[k]])
        box=np.column_stack([np.maximum(pool[:,0],rank[:,0]),np.minimum(pool[:,1],rank[:,1])])
        ok,b=tighten(box);compatible=compatible and ok
        close(b,f["intersection"][x][0]);out.append(b)
    assert compatible==f["compatible"]
    return compatible,np.asarray(out)
def support_extrema(v,b):
    # Independent optimization: aggregate the equal-valued cells first,
    # then solve the small linear program in the distinct values.
    vals,inv=np.unique(v,return_inverse=True)
    lo=np.bincount(inv,weights=b[:,0]);hi=np.minimum(1,np.bincount(inv,weights=b[:,1]))
    if len(vals)==1:return np.array([vals[0],vals[0]])
    opt=dict(A_eq=[np.ones(len(vals))],b_eq=[1.],bounds=list(zip(lo,hi)),method="highs")
    l=linprog(vals,**opt);u=linprog(-vals,**opt)
    assert l.success and u.success,(l.message,u.message)
    pad=1e-11*max(1.,abs(vals[0]),abs(vals[-1]))
    return np.array([max(vals[0],l.fun-pad),min(vals[-1],-u.fun+pad)])
def validation_interval(v,h,a):
    vals,inv=np.unique(v,return_inverse=True);N=h.sum()
    if len(vals)==1:return np.array([vals[0],vals[0]])
    H=np.bincount(inv,weights=h)
    if len(vals)==2 and np.array_equal(vals,[0,1]):return np.array(cp(int(H[1]),int(N),a))
    mu=H@vals/N;var=H@((vals-mu)**2)/(N-1)
    d=math.sqrt(2*var*math.log(2/a)/N)+7*(vals[-1]-vals[0])*math.log(2/a)/(3*(N-1))+1e-12
    return np.array([max(vals[0],mu-d),min(vals[-1],mu+d)])
def vectors(c,A,x):
    end=c["jcOperatorFailure"]+(1-c["jcOperatorFailure"])*c["jcOperatorFN"] if x else c["jcOperatorFP"]
    cost=np.asarray([c["b"],c["d"],c["c"]] if x else [0,c["f"],c["c"]])
    total=c["jcOperatorCost"]+(c["b"]*end+c["d"]*(1-end) if x else c["f"]*end)
    return np.array([A==(0 if x else 1),A!=2,cost[A],np.where(A==2,end,A==(0 if x else 1)),np.where(A==2,c["jcOperatorFailure"],0),np.where(A==2,total,cost[A])],dtype=float)
def metrics(c,V,P,upper=True):
    # V indexed class, functional, lower/upper.
    m=lambda j: min((1-p)*V[0,j,0]+p*V[1,j,0] for p in P)
    M=lambda j: max((1-p)*V[0,j,1]+p*V[1,j,1] for p in P)
    return dict(fnUpper=V[1,0,1],fpUpper=V[0,0,1],coverageLower=m(1),lossUpper=M(2),endFNUpper=V[1,3,1],endFPUpper=V[0,3,1],failureUpper=M(4),totalUpper=M(5))
def gates(c,b):
    return dict(fn=b["fnUpper"]<=c["safeFN"],fp=b["fpUpper"]<=c["safeFP"],coverage=b["coverageLower"]>=c["safeCoverage"],endFN=b["endFNUpper"]<=c["jcEndFN"],endFP=b["endFPUpper"]<=c["jcEndFP"],failed=b["failureUpper"]<=c["jcFail"],loss=b["totalUpper"]<=c["jcRisk"])
def verify(folder):
    configs=epochs=checks=candidates=0;worst=0.;lp=0;selected_count=0;scope_count=0;scope_violations=0
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float);assert a.shape==b.shape,(a.shape,b.shape)
        if not a.size:return
        z=float(np.max(np.abs(a-b)));checks+=a.size;worst=max(worst,z);assert np.isfinite(z) and z<=tol,(z,a,b)
    for file in sorted(Path(folder).glob("run-*.json")):
        row=json.loads(file.read_text(encoding="utf-8"));r=row["result"];c=r["appliedModel"];configs+=1
        shape=[(n+1)*(n+2)//2 for n in c["groups"]];cells=list(itertools.product(*[[(m,k) for m in range(n+1) for k in range(m+1)] for n in c["groups"]]))
        delivered=np.array([sum(m for m,k in v) for v in cells]);K=len(cells)
        close(shape,r["shape"]);close(delivered,[z["delivered"] for z in r["states"]]);assert [z["i"] for z in r["states"]]==list(range(K))
        for e,s in zip(r["epochs"],r["summary"]):
            epochs+=1;fit=e["fit"];inp=e["input"];alpha=c["alpha"]/(c["jcEpochs"]*c["reps"])
            close([alpha,alpha/3,alpha/6],[fit["alpha"],fit["sourceAlpha"],fit["priorAlpha"]])
            ok,box=source(c,e,alpha/3,close);close(box,fit["source"])
            boxes=[]
            for x in range(2):
                b=np.clip(box[x]+np.array([-c["jcDrift"],c["jcDrift"]]),0,1)
                valid,b=tighten(b);assert valid;boxes.append(b)
            boxes=np.asarray(boxes);close(boxes,fit["boxes"]);assert ok==fit["sourceCompatible"]
            P0=np.array(cp(inp["audit"]["k"],inp["audit"]["n"],alpha/6));P=np.clip(P0+np.array([-c["jcPriorChange"],c["jcPriorChange"]]),0,1)
            close(P0,fit["P0"]);close(P,fit["P"])
            l0,u0=boxes[0].T;l1,u1=boxes[1].T
            a=P[0]*l1;b=(1-P[0])*u0;d=P[1]*u1;f=(1-P[1])*l0
            L=np.divide(a,a+b,out=np.zeros(K),where=a+b>0);U=np.divide(d,d+f,out=np.ones(K),where=d+f>0)
            if not ok:L=np.zeros(K);U=np.ones(K)
            theta=c["f"]/(c["b"]+c["f"]-c["d"]);cap=min(c["c"],c["safeRiskCap"])
            action=np.where((U<theta)&(c["b"]*U<=cap)&c["safeAction0"],0,np.where((L>theta)&(c["f"]+(c["d"]-c["f"])*L<=cap)&c["safeAction1"]&(delivered>=c["safeMinDelivered"]),1,2))
            close(np.column_stack([L,U,action]),[[v["lo"],v["hi"],v["safe"]] for v in fit["decision"]])
            N=c["safeLevels"];level=alpha/(3*2*2*6*(N*N+1));close(level,fit["level"])
            truth=np.asarray(e["target"]);p=e["pi"];source_law=np.asarray(e["source"]);close(truth.sum(axis=1),[1,1]);close(source_law.sum(axis=1),[1,1])
            tv=np.abs(truth-source_law).sum(axis=1)/2;close(tv,e["tv"])
            invalid=sum(a["e"]>b["e"]+1e-12 or a["h"]>b["h"]+1e-12 for a,b in zip(e["actual"],inp["declared"]))
            scope=invalid<=c["sourceBadBudget"] and max(tv)<=c["jcDrift"]+1e-12 and abs(p-e["pi0"])<=c["jcPriorChange"]+1e-12
            assert scope==e["scope"]==s["scope"];scope_count+=scope
            val=np.asarray(inp["validation"]);assert np.all(val.sum(axis=1)==c["safeValidationN"])
            cache={};rows=[];all_good=ok;computed=[]
            for i,z in enumerate(fit["candidates"]):
                candidates+=1
                if i==N*N:A=np.full(K,2)
                else:
                    t0=theta*(i//N)/(N-1);t1=theta+(1-theta)*(i%N)/(N-1)
                    close([t0,t1],[z["t0"],z["t1"]])
                    A=np.where(((action==0)&(U<=t0))|((action==1)&(L>=t1)),action,2)
                assert np.array_equal(A,z["actions"]);V=np.zeros((2,6,2));emp=V.copy();actual=np.zeros((2,6));compat=True
                for x in range(2):
                    for j,v in enumerate(vectors(c,A,x)):
                        key=(x,tuple(v))
                        if key not in cache:
                            B=boxes[x] if ok else np.tile([0.,1.],(K,1))
                            model=support_extrema(v,B);vv=validation_interval(v,val[x],level)
                            cache[key]=model,vv;lp+=2*int(len(np.unique(v))>1)
                        model,vv=cache[key]
                        q=np.array([max(model[0],vv[0]),min(model[1],vv[1])])
                        close(model,z["B"][x][j]["model"]);close(vv,z["B"][x][j]["validation"]);close(q,z["B"][x][j]["combined"])
                        V[x,j]=q;compat=compat and q[0]<=q[1]+1e-12;actual[x,j]=v@truth[x]
                bd=metrics(c,V,P);g=gates(c,bd)
                close(list(bd.values()),[z["bounds"][k] for k in bd]);assert g==z["gates"];assert compat==z["compatible"]
                all_good=all_good and compat;rows.append((i,bd,compat and all(g.values())))
                ac=metrics(c,np.repeat(actual[:,:,None],2,axis=2),[p,p])
                ac=dict(fn=ac["fnUpper"],fp=ac["fpUpper"],coverage=ac["coverageLower"],loss=ac["lossUpper"],endFN=ac["endFNUpper"],endFP=ac["endFPUpper"],failed=ac["failureUpper"],total=ac["totalUpper"])
                close(list(ac.values()),[e["all"][i][k] for k in ac]);computed.append(ac)
            assert all_good==fit["compatible"]
            ranked=sorted([z for z in rows if z[2] and all_good],key=lambda z:(z[1]["totalUpper"],-z[1]["coverageLower"],z[0]))
            for i,b,f in rows:assert fit["candidates"][i]["feasible"]==(f and all_good)
            sel=ranked[0][0] if ranked else None;assert sel==fit["selected"]==s["selected"]
            covered=bool(all_good and np.all(truth>=boxes[:,:,0]-1e-9) and np.all(truth<=boxes[:,:,1]+1e-9) and P[0]-1e-9<=p<=P[1]+1e-9);assert covered==e["covered"]==s["covered"]
            if sel is not None:
                selected_count+=1;b=rows[sel][1];a=computed[sel]
                v=max(a["fn"]-b["fnUpper"],a["fp"]-b["fpUpper"],b["coverageLower"]-a["coverage"],a["endFN"]-b["endFNUpper"],a["endFP"]-b["endFPUpper"],a["failed"]-b["failureUpper"],a["total"]-b["totalUpper"],a["loss"]-b["lossUpper"])
                close(v,e["violation"]);scope_violations+=scope and v>1e-8
            else:assert e["violation"] is None
    assert configs>0
    return dict(configurations=configs,epochs=epochs,candidates=candidates,lp_calls=lp,numeric_checks=checks,max_absolute_error=worst,selected=selected_count,in_scope=scope_count,violations_in_scope=scope_violations)
if __name__=="__main__":print(json.dumps(verify(sys.argv[1]),indent=2,default=lambda v:v.item()))
