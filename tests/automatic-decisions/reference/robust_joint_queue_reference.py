"""Independent E2.48 reference: direct latent enumeration of all policy
metrics, scalar Bellman/rectangular bounds, and exact small Pareto front.
No execution of JavaScript and no use of its returned probabilities.
"""
import json,sys,math
from pathlib import Path
from itertools import product
from functools import lru_cache
import numpy as np

KEYS="loss decisionLoss queryCost serviceCost waitLoss failureCost staffCost coverage autoMiss autoFalse miss false failed deadlineFail rejected serviceFail queries services waitTicks completed".split()
IX={k:i for i,k in enumerate(KEYS)}
DIMS=[IX[k] for k in ("loss","autoMiss","autoFalse","miss","false","failed","coverage")]

def model(c,reserve):
    J=c["jobs"];L=c["laws"];H=c["jqHorizon"];N=len(J);all_done=(1<<N)-1
    prior=np.array([j["p"] for j in J]).T
    e=np.array([[[1,(1-l["drop0"])*(1-l["u0"]),(1-l["drop0"])*l["u0"],l["drop0"]],[1,(1-l["drop1"])*(1-l["u1"]),(1-l["drop1"])*l["u1"],l["drop1"]]] for l in L])
    marginal=(1-prior[:,:,None])*e[:,None,0,:]+prior[:,:,None]*e[:,None,1,:]
    post=np.divide(prior[:,:,None]*e[:,None,1,:],marginal,out=np.broadcast_to(prior[:,:,None],marginal.shape).copy(),where=marginal>0)
    threat=prior.sum(axis=1);normal=N-threat
    initial=(0,c["jqBudget"],(0,)*N,0)
    def terminal(s):return s[3]==all_done
    def statekey(s):return f"{s[0]}|{s[1]}|{''.join(map(str,s[2]))}|{s[3]}"
    @lru_cache(None)
    def info(s):
        idx=(slice(None),np.arange(N),list(s[2]))
        return marginal[idx].prod(axis=1),post[idx]
    @lru_cache(None)
    def actions(s):
        t,b,o,done=s;lik,p=info(s);cal=c["calendar"][t] if t<H else [False]*3
        choices=[]
        for j in range(N):
            if done&(1<<j) or J[j]["arrival"]>t:choices.append([-1]);continue
            pp=p[lik>0,j];safe=[]
            if len(pp):
                lo,hi=min(pp),max(pp);theta=c["f"]/(c["b"]+c["f"]-c["d"]);cap=min(c["c"],c["safetyRisk"],c["safeRiskCap"])
                if hi<theta and c["b"]*hi<=cap and c["safeAction0"]:safe=[0]
                elif lo>theta and c["f"]+(c["d"]-c["f"])*lo<=cap and c["safeAction1"] and int(o[j] in (1,2))>=c["safeMinDelivered"]:safe=[1]
            z=safe+[5]
            if t<J[j]["deadline"]:
                z+=[4]
                if cal[0] and b>0 and o[j]==0:z+=[2]
                if cal[1]:z+=[6]
                if reserve and cal[2]:z+=[7]
            choices.append(z)
        return tuple(a for a in product(*choices) if a.count(2)<=1 and a.count(4)<=c["jqQueue"] and a.count(6)<=1 and a.count(7)<=1)
    def local(s,a,k,x):
        """Conditional expectation given actual binary states x (or their
        posterior probabilities for Bellman). Operator results are latent."""
        v=np.zeros(len(KEYS))
        def add(name,z):v[IX[name]]+=z
        for j,d in enumerate(a):
            p=x[j]
            if d in (0,1):
                miss=p if d==0 else 0;fp=1-p if d==1 else 0
                add("decisionLoss",c["b"]*miss+c["f"]*fp+(c["d"]*p if d==1 else 0));add("coverage",1);add("completed",1)
                add("autoMiss",miss);add("autoFalse",fp);add("miss",miss);add("false",fp)
            elif d==5:
                add("decisionLoss",c["b"]*p);add("failureCost",c["failureCost"]);add("miss",p);add("failed",1);add("completed",1)
                add("deadlineFail" if s[0]>=J[j]["deadline"] else "rejected",1)
            elif d in (2,4):
                add("waitTicks",1);add("waitLoss",c["queueWaitCost"])
                if d==2:add("queries",1);add("queryCost",c["jqQueryCost"])
            elif d in (6,7):
                o=L[k]["operators"][d-6];success=o["success"];fail=1-success;miss=p*(1-success*(1-o["fn"]));fp=(1-p)*success*o["fp"]
                add("decisionLoss",c["b"]*miss+c["f"]*fp+c["d"]*p*success*(1-o["fn"]))
                add("miss",miss);add("false",fp);add("failed",fail);add("serviceFail",fail);add("failureCost",fail*c["failureCost"])
                add("serviceCost",o["cost"]);add("services",1);add("waitTicks",1);add("waitLoss",c["queueWaitCost"]);add("completed",1)
        v[IX["loss"]]=sum(v[IX[k]] for k in ("decisionLoss","queryCost","serviceCost","waitLoss","failureCost","staffCost"))
        return v
    @lru_cache(None)
    def branches(s,a):
        t,b,o,done=s;done|=sum(1<<j for j,d in enumerate(a) if d in (0,1,5,6,7))
        if 2 not in a:return (((t+1,b,o,done),np.ones(2)),)
        j=a.index(2);lik,_=info(s);out=[]
        for y in (1,2,3):
            pr=marginal[:,j,y]
            if np.any(pr*lik>0):
                oo=list(o);oo[j]=y;out.append(((t+1,b-1,tuple(oo),done),pr))
        return tuple(out)
    @lru_cache(None)
    def immediate(s,a):
        _,p=info(s);return np.array([local(s,a,k,p[k]) for k in range(2)])
    def score(v,pen):
        return v[:,IX["loss"]]+pen*(v[:,IX["autoMiss"]]/threat+v[:,IX["autoFalse"]]/normal+v[:,IX["miss"]]/threat+v[:,IX["false"]]/normal+v[:,IX["failed"]]/N-v[:,IX["coverage"]]/N)
    staff=c["jqStaffCost"] if reserve else 0
    def scalar(mode,w,pen):
        w=np.asarray(w)
        @lru_cache(None)
        def rec(s):
            if terminal(s):return 0.
            lik,_=info(s);ww=w*lik
            if ww.sum()==0:ww=lik
            ww=ww/ww.sum()
            z=[]
            for a in actions(s):
                vv=score(immediate(s,a),pen)
                if mode=="rect":
                    v=vv.copy()
                    for ss,pr in branches(s,a):v+=pr*rec(ss)
                    z.append(max(v[lik>0]))
                else:
                    v=ww@vv
                    for ss,pr in branches(s,a):v+=float(ww@pr)*rec(ss)
                    z.append(v)
            return min(z)
        return (rec(initial)+staff)/N
    def metrics(v):
        z={k:v[:,i]/N for i,k in enumerate(KEYS)}
        z["staffCost"]=np.full(2,staff/N);z["loss"]=z["loss"]+staff/N
        z.update(fn=v[:,IX["miss"]]/threat,fp=v[:,IX["false"]]/normal,autoFN=v[:,IX["autoMiss"]]/threat,autoFP=v[:,IX["autoFalse"]]/normal)
        return z
    def gates(m):
        return dict(autoFN=max(m["autoFN"])<=c["safeFN"]+1e-10,autoFP=max(m["autoFP"])<=c["safeFP"]+1e-10,fn=max(m["fn"])<=c["jqEndFN"]+1e-10,fp=max(m["fp"])<=c["jqEndFP"]+1e-10,failed=max(m["failed"])<=c["failureLimit"]+1e-10,coverage=min(m["coverage"])>=c["requiredCoverage"]-1e-10,loss=max(m["loss"])<=c["riskLimit"]+1e-10)
    def exact():
        def prune(values):
            f=[]
            for v in values:
                q=v.copy();q[:,-1]*=-1
                if any(np.all(z<=q) for _,z in f):continue
                f=[(a,z) for a,z in f if not np.all(q<=z)];f.append((v,q))
            return [a for a,_ in f]
        @lru_cache(None)
        def rec(s):
            if terminal(s):return [np.zeros((2,len(DIMS)))]
            F=[]
            for a in actions(s):
                G=[immediate(s,a)[:,DIMS]]
                for z,pr in branches(s,a):G=prune(x+pr[:,None]*y for x in G for y in rec(z))
                F=prune(F+G)
            return F
        F=rec(initial);v0=[];v1=[]
        for z in F:
            v=np.zeros((2,len(KEYS)));v[:,DIMS]=z;m=metrics(v);r=max(m["loss"]);v0.append(r)
            if all(gates(m).values()):v1.append(r)
        return min(v0),min(v1) if v1 else None
    def evaluate(p):
        # Direct enumeration of latent binary classes and all potential
        # ternary measurements (also those never requested); conditional
        # expected operator outcomes then integrated. Independent of Bellman.
        result=np.zeros((2,len(KEYS)));paths=0;nodes=0
        for k in range(2):
            for latent in product(range(6),repeat=N):
                x=np.array([z//3 for z in latent]);y=[z%3+1 for z in latent]
                prob=math.prod((prior[k,j] if x[j] else 1-prior[k,j])*e[k,x[j],y[j]] for j in range(N))
                if prob<=0:continue
                s=initial;tree=p.get("tree");v=np.zeros(len(KEYS));paths+=1
                while not terminal(s):
                    nodes+=1
                    a=tuple(tree["a"] if p["mode"]=="exact" else p["plan"][statekey(s)])
                    assert a in actions(s),(s,a)
                    if p["mode"]=="edf":
                        order=sorted(range(N),key=lambda j:(J[j]["deadline"],J[j]["arrival"],j));rank={0:0,1:0,6:1,7:2,2:3,4:4,5:5,-1:0}
                        assert tuple(rank[a[j]] for j in order)==min(tuple(rank[z[j]] for j in order) for z in actions(s))
                    v+=local(s,a,k,x)
                    br=branches(s,a)
                    i=0 if 2 not in a else next(i for i,(z,_) in enumerate(br) if z[2][a.index(2)]==y[a.index(2)])
                    if p["mode"]=="exact":tree=tree["children"][i]
                    s=br[i][0]
                    assert s[0]<=H+1 and s[1]>=0
                if p["mode"]=="exact":assert tree is None
                result[k]+=prob*v
        return metrics(result),paths,nodes
    return dict(scalar=scalar,exact=exact,evaluate=evaluate,gates=gates,initial=initial,actions=actions,info=info,threat=threat)

def verify(folder):
    checks=0;maxerr=0.;configs=0;policies=0;paths=0;nodes=0;exact=0;bellman=0
    def close(a,b,tol=5e-8):
        nonlocal checks,maxerr
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float);assert a.shape==b.shape,(a.shape,b.shape)
        if not a.size:return
        z=float(np.max(np.abs(a-b)));checks+=a.size;maxerr=max(maxerr,z);assert np.isfinite(z) and z<=tol,(z,a,b)
    for f in sorted(Path(folder).glob("run-*.json")):
        row=json.loads(f.read_text(encoding="utf-8"));r=row["result"];c=r["appliedModel"];configs+=1
        assert json.loads(c["jqJobs"])==c["jobs"] and json.loads(c["jqLaws"])==c["laws"] and json.loads(c["jqCalendar"])==c["calendar"]
        rows={v["policy"]:v for v in r["summary"]};eligible=[];allrisk=[];bounds=[];cb=[]
        for design in r["designs"]:
            reserve=design["reserve"];m=model(c,reserve);ps=[p for p in r["policies"] if p["reserve"]==reserve];base=[];dual=[];rect=None;designrisk=[];designeligible=[]
            for p in ps:
                z,pa,no=m["evaluate"](p);paths+=pa;nodes+=no;policies+=1
                for k,v in z.items():close(v,[x[k] for x in p["vertices"]])
                a=rows[p["name"]];g=m["gates"](z);assert a["gates"]==g and a["feasible"]==all(g.values())
                worst=max(z["loss"]);close([worst,min(z["coverage"]),max(z["fn"]),max(z["fp"]),max(z["autoFN"]),max(z["autoFP"]),max(z["failed"])],[a[k] for k in ("upperRisk","coverageLower","fn","fp","autoFN","autoFP","failed")])
                close([np.mean(z["loss"]),np.mean(z["coverage"]),np.mean(z["queries"]),np.mean(z["services"]),np.mean(z["waitTicks"]),np.mean(z["staffCost"])],[a[k] for k in ("loss","coverage","queries","services","waitTicks","staffCost")])
                close([1,1],z["completed"]);close(z["failed"],z["rejected"]+z["deadlineFail"]+z["serviceFail"])
                designrisk.append(worst);allrisk.append(worst)
                if a["feasible"]:eligible.append(worst);designeligible.append(worst)
                if p["mode"] in ("scalar","rect"):
                    vv=m["scalar"](p["mode"],p["w"],p["penalty"]);bellman+=1;close(vv,p["value"])
                    if p["mode"]=="rect":rect=vv;assert vv>=worst-1e-8
                    elif p["penalty"]==0:base.append(vv)
                    else:
                        g0=c["safeFN"]+c["safeFP"]+c["jqEndFN"]+c["jqEndFP"]+c["failureLimit"]-c["requiredCoverage"]
                        dual.append(vv-p["penalty"]*g0/len(c["jobs"]))
            pad=design["pad"];lb=max(0,max(base)-pad);clb=max([lb]+[v-pad for v in dual]);exact_bad=False
            if design["exact"]["status"]=="exact":
                opt,co=m["exact"]();exact+=1;lb=max(0,opt-pad)
                close(opt,min(designrisk))
                if co is None:assert design["exact"]["constrained"] is None;exact_bad=True
                else:close(co,design["exact"]["constrained"]);clb=max(0,co-pad)
            bad=exact_bad or clb>c["riskLimit"]+1e-8
            assert bad==design["provenInfeasible"] and len(designeligible)==design["feasible"]
            close([lb,clb,min(designrisk),rect],[design[k] for k in ("lower","constrainedLower","upper","rectangularUpper")]);bounds.append(lb)
            if not bad:cb.append(clb)
        close([min(bounds),min(allrisk),min(allrisk)-min(bounds)],[r["lowerBound"],r["upperBound"],r["optimalityGap"]])
        assert r["best"] in rows and rows[r["best"]]["unconstrained"]
        if cb:close(min(cb),r["constrainedLower"])
        else:assert r["constrainedLower"] is None
        if eligible:
            assert r["status"]=="feasible_library" and rows[r["selected"]]["selected"] and rows[r["selected"]]["feasible"]
            close([min(eligible),min(eligible)-min(cb)],[r["constrainedUpper"],r["constrainedGap"]])
        else:assert r["selected"] is None and r["constrainedUpper"] is None and r["status"]==("no_feasible_candidate" if cb else "proven_infeasible")
        F=[v for v in rows.values() if v["feasible"]]
        expected=[v["policy"] for v in F if not any(u is not v and u["upperRisk"]<=v["upperRisk"]+1e-10 and u["failed"]<=v["failed"]+1e-10 and u["coverageLower"]>=v["coverageLower"]-1e-10 and (u["upperRisk"]<v["upperRisk"]-1e-10 or u["failed"]<v["failed"]-1e-10 or u["coverageLower"]>v["coverageLower"]+1e-10) for u in F)]
        assert expected==r["pareto"]
    assert configs>0
    return dict(configurations=configs,policies=policies,latent_paths=paths,policy_nodes=nodes,exact_fronts=exact,bellman_checks=bellman,numeric_checks=checks,max_absolute_error=maxerr)
if __name__=="__main__":print(json.dumps(verify(sys.argv[1]),indent=2))
