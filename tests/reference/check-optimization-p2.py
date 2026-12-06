"""Independent Python/SciPy arithmetic reference for frozen joint rules.
Checks the complete saved histogram-based finite design, not trained actions.
Usage: python check-optimization-p2.py shard.ndjson ...
"""
import json
import math
import sys
from functools import lru_cache

import numpy as np
from scipy.optimize import brentq

TOL=1e-8
checks=0


def eq(a,b):
    global checks
    if a is None or b is None:
        assert a is None and b is None,(a,b)
    else:
        assert abs(a-b)<=TOL*max(1,abs(b)),(a,b)
    checks+=1


def clip(x):
    return min(1.0,max(0.0,x))


def metrics(c,H):
    n0,n1=map(sum,H)
    n=n0+n1
    L=[[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]]
    risk=sum(H[x][a]*L[x][a] for x in range(2) for a in range(3))/n
    return dict(N=n,N0=n0,N1=n1,coverage=1-(H[0][2]+H[1][2])/n,loss=risk,miss=H[1][0]/n,false=H[0][1]/n,fn=H[1][0]/n1 if n1 else None,fp=H[0][1]/n0 if n0 else None)


@lru_cache(maxsize=200000)
def wait(lam,mu,s,t):
    rho=lam/(s*mu)
    if rho>=1:return rho,None
    if lam==0:return rho,0.0
    a=lam/mu
    # Erlang C via its defining finite sum, rather than Erlang B recurrence.
    top=a**s/math.factorial(s)/(1-rho)
    C=top/(sum(a**j/math.factorial(j) for j in range(s))+top)
    return rho,C*math.exp(-(s*mu-lam)*t)


def qcov(c,s):
    lam,mu,t,w=(c[k] for k in ("optP2Arrival","optP2Service","optP2Deadline","optP2WaitMax"))
    if lam==0:return 0.0
    _,tail=wait(lam,mu,s,t)
    if tail is not None and tail<=w:return 0.0
    if w==0:return 1.0
    hi=min(lam,s*mu)
    def f(x):
        _,v=wait(x,mu,s,t)
        return (1.0 if v is None else v)-w
    root=brentq(f,0,hi,xtol=1e-13)
    return clip(1-root/lam+1e-12)


def staff_list(c):
    return list(range(c["optP2StaffMin"],c["optP2StaffMax"]+1)) if c["optP2Queue"] else [0]


def row(c,r,s,eps,K,alpha,qcs):
    v=r["validation"];L=max(c[k] for k in ("b","f","d","c"));h=lambda n:math.sqrt(math.log(4*K/alpha)/(2*n))
    risk0=min(L,v["loss"]+L*h(v["N"]));cov0=clip(v["coverage"]-h(v["N"]))
    fn0=clip(v["fn"]+h(v["N1"])) if v["fn"] is not None else None
    fp0=clip(v["fp"]+h(v["N0"])) if v["fp"] is not None else None
    risk=min(L,risk0+L*eps);cov=clip(cov0-eps);fn=clip(fn0+eps) if fn0 is not None else None;fp=clip(fp0+eps) if fp0 is not None else None
    q=c["optP2Queue"];cost=r["projectCost"]+(s*c["optP2StaffCost"] if q else 0)
    required=max(c["requiredCoverage"],qcs[s]) if q else c["requiredCoverage"]
    lam=c["optP2Arrival"]*(1-cov) if q else None
    rho,tail=wait(lam,c["optP2Service"],s,c["optP2Deadline"]) if q else (None,None)
    missing=any(c.get(k,False) for k in ("optRequirePointwise","optRequireTechnical","optRequireStability","optRequireDeadline"))
    feasible=fn is not None and fp is not None and not missing and risk<=c["riskLimit"]+1e-12 and cov>=required-1e-12 and fn<=c["optFNMax"]+1e-12 and fp<=c["optFPMax"]+1e-12 and cost<=c["optCostMax"]+1e-12 and (not q or tail is not None and tail<=c["optP2WaitMax"])
    radius=None
    if fn0 is not None and fp0 is not None:
        rr=[1 if required==0 else cov0-required,1 if c["riskLimit"]>=L else (c["riskLimit"]-risk0)/L,1 if c["optFNMax"]==1 else c["optFNMax"]-fn0,1 if c["optFPMax"]==1 else c["optFPMax"]-fp0]
        if min(rr)>=-1e-12 and cost<=c["optCostMax"]+1e-12 and not missing:radius=clip(min(rr))
    return dict(id=r["id"]+":S"+str(s),ruleId=r["id"],method=r["method"],agents=r["agents"],staff=s,upperRisk=risk,tight=cov,fnUpper=fn,fpUpper=fp,cost=cost,robustRadius=radius,queueArrival=lam,queueRho=rho,queueWait=tail,queueCoverage=qcs[s] if q else None,requiredCoverage=required,status="feasible" if feasible else "not_certified")


def pick(rows):
    a=[v for v in rows if v["status"]=="feasible"]
    if not a:return None
    # JS localeCompare tie-breaking differs from Python lexicography for
    # punctuation. Verify membership in objective/cost tie set separately.
    return min(a,key=lambda v:(v["upperRisk"],v["cost"]))


def front_ids(rows):
    rows=[v for v in rows if v["status"]=="feasible"]
    if not rows:return set()
    a=np.array([[r["upperRisk"],1-r["tight"],r["cost"],-(r["robustRadius"] or 0)] for r in rows])
    u,inverse=np.unique(a,axis=0,return_inverse=True)
    inverse=inverse.reshape(-1)
    keep=np.ones(len(u),dtype=bool)
    # Independent exhaustive dominance on unique vectors, vectorized in blocks.
    for i in range(0,len(u),64):
        v=u[i:i+64]
        dominates=(u[None,:,:]<=v[:,None,:]).all(axis=2)&(u[None,:,:]<v[:,None,:]).any(axis=2)
        keep[i:i+len(v)]=~dominates.any(axis=1)
    return {r["id"] for r,k in zip(rows,inverse) if keep[k]}


def epsilon_front(found,exact):
    if not found or not exact:return None
    vectors=lambda rows:np.unique(np.array([[r["upperRisk"],1-r["tight"],r["cost"],-(r["robustRadius"] or 0)] for r in rows]),axis=0)
    F,E=vectors(found),vectors(exact)
    scale=np.maximum(1e-12,np.ptp(np.concatenate((F,E)),axis=0))
    worst=0.0
    for i in range(0,len(E),64):
        v=E[i:i+64]
        err=np.maximum(0,(F[None,:,:]-v[:,None,:])/scale).max(axis=2)
        worst=max(worst,float(err.min(axis=1).max()))
    return worst


def restricted_bell(n,m):
    a=[1]
    for k in range(1,n+1):a.append(sum(math.comb(k-1,j-1)*a[k-j] for j in range(1,min(k,m)+1)))
    return a[n]


def check_run(c,r):
    n=sum(c["groups"]);reps=c["structReps"];a=r["algorithm"];K=r["planned"]["rules"];alpha=r["planned"]["alphaValidation"]
    eq(alpha,c["alpha"]/(2*reps))
    eq(r["planned"]["alphaTest"],c["alpha"]/(2*reps*(4 if n<=6 else 3)))
    assert len(set(r["seeds"]))==5
    if r["status"]=="insufficient_calibration":
        assert r["selected"] is None and not r["rows"];return
    assert len(r["rules"])<=K and all(v["method"]!=10 for v in r["rules"])
    if a=="exact":
        assert n<=6 and r["fullUniverse"] and len(r["rules"])==sum(restricted_bell(i,c["structMax"]) for i in range(c["optP2MinAgents"],n+1))*len(c["optMethods"])
    else:assert all(v["count"]<=c["optP2Budget"] for v in r["archives"])
    qcs={s:qcov(c,s) for s in staff_list(c)} if c["optP2Queue"] else {}
    for v in r["rules"]:
        for key,x in metrics(c,v["validation"]["hist"]).items():eq(v["validation"][key],x)
    ref=[row(c,v,s,c["optTV"],K,alpha,qcs) for v in r["rules"] for s in staff_list(c)]
    assert len(ref)==len(r["rows"]);by={v["id"]:v for v in ref}
    for actual in r["rows"]:
        v=by[actual["id"]];assert actual["status"]==v["status"],(actual,v)
        for k in ("upperRisk","tight","fnUpper","fpUpper","cost","robustRadius","queueArrival","queueRho","queueWait","queueCoverage","requiredCoverage"):eq(actual[k],v[k])
    # Compute front on the actual numeric vectors to avoid changing strict
    # dominance on floating-point near ties across languages; arithmetic checked above.
    assert front_ids(r["rows"])=={v["id"] for v in r["front"]}
    best=pick(r["rows"]);actual=r["selected"]
    if best is None:assert actual is None and r["gain"] is None
    else:
        assert actual["status"]=="feasible";eq(actual["upperRisk"],best["upperRisk"]);eq(actual["cost"],best["cost"])
        for data in (r["baseline"],r["test"],r["stress"]):
            if data:
                for k,v in metrics(c,data["hist"]).items():eq(data[k],v)
        tb=row(c,{**next(v for v in r["rules"] if v["id"]==actual["ruleId"]),"validation":r["test"]},actual["staff"],c["optTV"],1,r["planned"]["alphaTest"]/2,qcs)
        assert tb["status"]==r["testBounds"]["status"]
        for k in ("upperRisk","tight","fnUpper","fpUpper","queueWait"):eq(tb[k],r["testBounds"][k])
        if r["gain"]:
            gain=r["baseline"]["loss"]-r["test"]["loss"];L=max(c[k] for k in ("b","f","d","c"));h=L*math.sqrt(2*math.log(4/r["planned"]["alphaTest"])/r["test"]["N"])
            eq(r["gain"]["mean"],gain);eq(r["gain"]["lo"],max(-L,gain-h));eq(r["gain"]["hi"],min(L,gain+h))
    zero=pick([row(c,v,s,0,K,alpha,qcs) for v in r["rules"] for s in staff_list(c)])
    old_count=math.inf
    for p in r["profile"]:
        pool=[row(c,v,s,p["epsilon"],K,alpha,qcs) for v in r["rules"] for s in staff_list(c)]
        x=pick(pool);count=sum(v["status"]=="feasible" for v in pool)
        assert count==p["feasible"] and count<=old_count;old_count=count
        eq(p["upperRisk"],x["upperRisk"] if x else None)
        eq(p["price"],x["upperRisk"]-zero["upperRisk"] if x and zero else None)
        if p["selected"]:
            chosen=next(v for v in pool if v["id"]==p["selected"])
            base=row(c,next(v for v in r["rules"] if v["id"]==chosen["ruleId"]),chosen["staff"],0,K,alpha,qcs)
            eq(p["fixedInflation"],chosen["upperRisk"]-base["upperRisk"])
    previous=None
    for u in r["utility"]:
        best_n=pick([v for v in ref if v["agents"]==u["agents"]])
        eq(u["upperRisk"],best_n["upperRisk"] if best_n else None)
        eq(u["marginalGain"],previous-u["upperRisk"] if previous is not None and u["upperRisk"] is not None else None)
        previous=u["upperRisk"]
    for x in (0,1):
        d=min(1,c["groups"][0]*abs(c["u"][1][0]-.45)*c["optP2Drift"])*x+c["optP2Cross"]+n*max(abs(.35-(1-c["drop"])),abs(.75-(1-c["drop"])))*c["optP2MNAR"]+len(c["groups"])*c["optP2Bias"]
        eq(r["stressTV"][x],clip(d))
    assert r["stressWithinRadius"]==(max(r["stressTV"])<=c["optTV"])


def check_unit(u):
    c=u["config"];runs=u["runs"]
    assert u["schema"]=="e2-opt-p2-campaign-1"
    assert len(runs)==(4 if sum(c["groups"])<=6 else 3)
    assert len({tuple(r["seeds"]) for r in runs})==1
    for r in runs:check_run(c,r)
    exact=next((v for v in runs if v["algorithm"]=="exact"),None)
    for r in runs:
        gap=None
        if exact and r["selected"]:
            assert exact["selected"] is not None, "Approximation admitted without an exact feasible candidate"
            raw_gap=r["selected"]["upperRisk"]-exact["selected"]["upperRisk"]
            assert raw_gap>=-1e-12, "Negative exact objective gap"
            gap=max(0,raw_gap)
        eq(r["referenceGap"],gap)
        eq(r["epsilon"],epsilon_front(r["front"],exact["front"]) if exact else None)
        if exact and exact["front"]:
            ids={v["id"] for v in r["front"]}
            eq(r["exactFrontRecall"],sum(v["id"] in ids for v in exact["front"])/len(exact["front"]))
        else:assert r["exactFrontRecall"] is None


if __name__=="__main__":
    assert len(sys.argv)>1
    units=set()
    for path in sys.argv[1:]:
        with open(path,encoding="utf-8") as f:
            for line in f:
                u=json.loads(line);key=(u["index"],u["rep"])
                assert key not in units;units.add(key);check_unit(u)
    print(f"P2 independent arithmetic: {len(units)} paired units; {checks} numerical comparisons passed")
