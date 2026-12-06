"""Independent arithmetic audit of compact research evidence (not policy replay)."""
import json
import math
import sys
from itertools import combinations

checks = 0

def eq(a, b):
    global checks
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        assert math.isclose(a,b,abs_tol=1e-9,rel_tol=1e-9), (a,b)
    else:
        assert a == b, (a,b)
    checks += 1

def clip(x):
    return min(1,max(0,x))

def metrics(c,H):
    assert len(H)==2 and all(len(row)==3 and all(isinstance(v,int) and v>=0 for v in row) for row in H)
    n0,n1=map(sum,H)
    n=n0+n1
    assert n>0
    loss=sum(H[x][a]*[[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]][x][a] for x in range(2) for a in range(3))/n
    return n,n0,n1,loss,1-(H[0][2]+H[1][2])/n,H[1][0]/n1 if n1 else None,H[0][1]/n0 if n0 else None

def bounds(c,H,K,alpha):
    n,n0,n1,r,g,fn,fp=metrics(c,H)
    L=max(c[k] for k in ("b","f","d","c"))
    h=lambda x: math.sqrt(math.log(4*K/alpha)/(2*x))
    eps=c["optTV"]
    return dict(upperRisk=min(L,r+L*(h(n)+eps)),tight=clip(g-h(n)-eps),fnUpper=clip(fn+h(n1)+eps) if n1 else None,fpUpper=clip(fp+h(n0)+eps) if n0 else None)

def queue(c,g,s):
    if not c["optP2Queue"]:
        return None,None
    lam=c["optP2Arrival"]*(1-g)
    mu=c["optP2Service"]
    rho=lam/(s*mu)
    if rho>=1:return rho,None
    if lam==0:return rho,0
    a=lam/mu
    t=a**s/math.factorial(s)/(1-rho)
    erlang=t/(sum(a**j/math.factorial(j) for j in range(s))+t)
    return rho,erlang*math.exp(-(s*mu-lam)*c["optP2Deadline"])

def reconstruction(a,b):
    A={i:j for j,g in enumerate(a) for i in g}
    B={i:j for j,g in enumerate(b) for i in g}
    common=set(A)&set(B)
    pairs=list(combinations(common,2))
    return len(set(B)-set(A)),len(set(A)-set(B)),sum((A[i]==A[j])!=(B[i]==B[j]) for i,j in pairs),len(pairs)

def check(u):
    p=u["proof"]
    c=p["config"]
    K=p["planned"]["rules"]
    av=p["planned"]["alphaValidation"]
    at=p["planned"]["alphaTest"]
    eq(av,c["alpha"]/(2*c["structReps"]))
    eq(at,c["alpha"]/(2*c["structReps"]*16))
    eq(K,3*u["partitions"]*len(c["optMethods"]))
    if u["status"]!="complete":
        return
    L=max(c[k] for k in ("b","f","d","c"))
    base=p["baseline"]
    for r in p["runs"]+p["refits"]:
        s=r["selected"]
        if s is None:
            eq(r["test"],None);eq(r["gain"],None);continue
        for k,v in bounds(c,s["validation"],K,av).items():
            eq(s[k],v)
        eq(metrics(c,s["validation"])[0],c["structBlock"])
        eq(s["cost"],c["agentCost"]*sum(map(len,s["p"]))+c["groupCost"]*len(s["p"])+s["staff"]*c["optP2StaffCost"])
        rho,tail=queue(c,s["tight"],s["staff"])
        eq(s["queueRho"],rho);eq(s["queueWait"],tail)
        for k,v in bounds(c,r["test"],1,at/2).items():
            eq(r["testBounds"][k],v)
        eq(metrics(c,r["test"])[0],c["structTest"])
        eq(r["testBounds"]["queueWait"],queue(c,r["testBounds"]["tight"],s["staff"])[1])
        diff=metrics(c,base["test"])[3]-metrics(c,r["test"])[3]
        eq(r["gain"]["mean"],diff)
        h=L*math.sqrt(2*math.log(4/at)/c["structTest"])
        eq(r["gain"]["lo"],max(-L,diff-h));eq(r["gain"]["hi"],min(L,diff+h))
        e=r["economics"];a,b,d,n=reconstruction(base["p"],s["p"])
        for k,v in zip(("added","removed","changedPairs","commonPairs"),(a,b,d,n)):eq(e[k],v)
        staff=abs(s["staff"]-base["staff"])
        switch=(c["optResearchSwitchFixed"] if a+b+d+staff+(s["method"]!=base["method"]) else 0)+(a+b)*c["optResearchSwitchAgent"]+d*c["optResearchSwitchPair"]+staff*c["optResearchSwitchStaff"]
        cap=a*c["agentCost"]+max(0,len(s["p"])-len(base["p"]))*c["groupCost"]+max(0,s["staff"]-base["staff"])*c["optP2StaffCost"]
        eq(e["switchCharge"],switch);eq(e["incrementalCapital"],cap);eq(e["upfront"],switch+cap)
        op=lambda x:sum(map(len,x["p"]))*c["optResearchAgentRun"]+len(x["p"])*c["optResearchGroupRun"]+x["staff"]*c["optResearchStaffRun"]
        saving=op(base)-op(s)
        eq(e["operatingGain"],saving)
        A=sum(c["optResearchDiscount"]**j for j in range(c["optResearchHorizon"]))
        eq(e["annuity"],A)
        eq(e["upperLifecycle"],cap+switch+A*(op(s)+c["optResearchLossValue"]*s["upperRisk"]))
        lo=max(-L,r["gain"]["lo"]-2*L*c["optTV"])
        hi=min(L,r["gain"]["hi"]+2*L*c["optTV"])
        eq(e["lowerGain"],lo);eq(e["upperGain"],hi)
        per=lambda x:saving+c["optResearchLossValue"]*x
        eq(e["lowerNPV"],A*per(lo)-cap-switch);eq(e["upperNPV"],A*per(hi)-cap-switch)
        eq(e["accepted"],e["lowerNPV"]>0)
        eq(e["jointConfirmed"],s is not None and r["status"]=="feasible" and r["testBounds"]["status"]=="feasible" and e["accepted"])
        pb=None
        if per(lo)>0:
            accumulated=0
            for j in range(c["optResearchHorizon"]):
                accumulated+=c["optResearchDiscount"]**j
                if accumulated*per(lo)>cap+switch:
                    pb=j+1;break
        eq(e["payback"],pb)

if __name__=="__main__":
    records=[]
    seen=set()
    streams=set()
    for path in sys.argv[1:]:
        with open(path,encoding="utf-8") as f: data=json.load(f)
        for u in data["records"]:
            assert u["id"] not in seen
            seen.add(u["id"])
            for seed in u["seeds"]:
                assert seed not in streams
                streams.add(seed)
            records.append(u)
            check(u)
    assert records
    print(f"Research arithmetic: {len(records)} units, {checks} comparisons passed; no independent policy replay")
