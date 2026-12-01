"""Independent arithmetic and chronology audit of all economic trajectories."""
import json, math, sys, statistics
def near(a,b):
    assert math.isclose(a,b,abs_tol=1e-7,rel_tol=1e-9),(a,b)
def loss(c,a,x):
    return c["c"] if a==2 else c["b"]*x if a==0 else c["d"] if x else c["f"]
def verify(c,r):
    ev=r["events"]; N=c["steps"]; assert len(ev)==N
    p=c["structAuditDisagree"]; a=c["alpha"]
    d=[(loss(c,i,0)-loss(c,j,0),loss(c,i,1)-loss(c,j,1)) for i in range(3) for j in range(3)]
    true=[v for q in d for v in q]
    support=[v for x,y in d for v in [(x+y)/2,(x+y)/2+(x-y)/(2*p),(x+y)/2+(y-x)/(2*p)]]
    width=max(support)-min(support)
    looks=max(1,(N-1)//c["structPeriod"])*math.ceil(c["structEvidenceMax"]/c["structCheck"])
    for k,row in enumerate(r["summary"]):
        decision=sum(loss(c,v["actions"][k],v["x"]) for v in ev)
        op=sum(v["runCharges"][k] for v in ev)
        aud=sum(v["auditCharges"][k] for v in ev)
        search=sum(v["searchCharge"] for v in ev) if k==2 else 0
        reconf=sum(v["charge"] for v in ev) if k==2 else 0
        near(row["decisionLoss"],decision/N); near(row["operatingCost"],op); near(row["auditCost"],aud)
        near(row["searchCost"],search); near(row["reconfCost"],reconf)
        near(row["loss"],(decision+op+aud+search+reconf)/N)
    for v in ev:
        assert v["released"]==max(0,v["t"]-max(1,c["delay"])+1)
        assert v["training"]<=v["audited"]
        near(v["propensity"],p if v["proposalAt"] is not None and not v["agreement"] else c["structAuditBase"])
    for prop in r["proposals"]:
        assert prop["fitLast"]<prop["validationLast"]<prop["at"]
        for g in prop["checks"]:
            z=[v for v in ev if v["proposalAt"]==prop["at"] and g["first"]<=v["t"]<=g["last"]]
            assert len(z)==g["N"] and g["last"]<=g["t"]-max(1,c["delay"])
            vals=[]
            for v in z:
                i,j=v["currentAction"],v["nextAction"]
                x0=loss(c,i,0)-loss(c,j,0); x1=loss(c,i,1)-loss(c,j,1); m=(x0+x1)/2
                vals.append(m+((loss(c,i,v["x"])-loss(c,j,v["x"])-m)/v["propensity"] if v["audited"] else 0))
            n=len(vals); mean=statistics.mean(vals); var=statistics.variance(vals)
            rad_h=width*math.sqrt(math.log(4*looks/a)/(2*n))
            rad_b=math.sqrt(2*var*math.log(8*looks/a)/n)+7*width*math.log(8*looks/a)/(3*(n-1))
            delta=c["structEconomyDrift"]; radius=min(rad_h,rad_b) if delta==0 else rad_h
            H=min(c["structPaybackHorizon"],N-g["t"],c["structEconomyStableHorizon"])
            weights=[c["structEconomyDiscount"]**j for j in range(H)]; A=sum(weights)
            age=statistics.mean(g["t"]-v["t"] for v in z)
            bias=(max(true)-min(true))*min(1,delta*(age+sum(i*w for i,w in enumerate(weights))/A))
            lo=max(min(true),mean-radius-bias); hi=min(max(true),mean+radius+bias)
            cost=prop["charge"]+prop["searchCost"]+sum(v["auditCharges"][2]-v["auditCharges"][1] for v in ev if v["proposalAt"]==prop["at"] and v["t"]<g["t"])
            op=c["structEconomyGroupCost"]*(prop["currentGroups"]-prop["nextGroups"])
            near(g["mean"],mean); near(g["variance"],var); near(g["radius"],radius); near(g["bias"],bias); near(g["lower"],lo); near(g["upper"],hi); near(g["charge"],cost)
            if lo<=hi+1e-12:
                near(g["lowerNPV"],A*(lo+op)-cost); near(g["upperNPV"],A*(hi+op)-cost)
                assert g["accepted"]==(lo>=-c["structEconomyRiskIncrease"] and g["lowerNPV"]>c["structEconomyMinNPV"])
            else: assert not g["accepted"]
        if prop["status"]=="accepted": assert prop["checks"][-1]["accepted"]
    for z in r["economics"]["realizations"]:
        rows=ev[z["start"]:z["endExclusive"]]; assert z["complete"] and len(rows)==z["requests"]==z["horizon"]
        assert all(v["partition"]==z["to"] and v["realization"]==z["proposal"] and v["fitLast"]==rows[0]["fitLast"] for v in rows)
        assert not any(z["start"]<=u["t"]<z["endExclusive"] for u in r["updates"])
        gain=sum(c["structEconomyDiscount"]**i*(v["realizedDecisionGain"]+v["realizedOperatingGain"]) for i,v in enumerate(rows))
        near(z["realizedNPV"],gain-z["switchCost"]-z["searchCost"]-z["extraAuditCost"])
    return len(ev),len(r["proposals"]),sum(len(p["checks"]) for p in r["proposals"]),len(r["economics"]["realizations"])
if __name__=="__main__":
    n=units=events=proposals=checks=accepted=positive=0; losses=[]; decisions=[]
    for line in open(sys.argv[1],encoding="utf-8"):
        obj=json.loads(line); n+=1
        for r in obj["runs"]:
            e,p,g,k=verify(obj["c"],r); units+=1; events+=e; proposals+=p; checks+=g; accepted+=k
            positive+=sum(v["realizedNPV"]>0 for v in r["economics"]["realizations"])
            if r["unit"]["shift"]:
                losses.append(r["summary"][2]["loss"]-r["summary"][1]["loss"])
                decisions.append(r["summary"][2]["decisionLoss"]-r["summary"][1]["decisionLoss"])
    print("E2.26_INDEPENDENT "+json.dumps(dict(configurations=n,units=units,events=events,proposals=proposals,checks=checks,accepted=accepted,positiveNPV=positive,meanShiftDeltaTotal=statistics.mean(losses),meanShiftDeltaDecision=statistics.mean(decisions))))
