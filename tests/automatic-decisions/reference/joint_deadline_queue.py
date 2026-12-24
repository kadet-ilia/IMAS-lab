"""Independent event ledger and finite nominal allocation reference."""
import json,sys,math,itertools,functools,statistics
def near(a,b):
    assert math.isclose(a,b,abs_tol=1e-8,rel_tol=1e-8),(a,b)
def loss(c,a,x):
    return c["b"]*x if a==0 else c["d"] if x else c["f"]
def exact(c,v):
    # Independent state representation: each outstanding request is
    # (index, posterior, queried). Enumerate assignments including stop subset.
    b=c["b"];f=c["f"];d=c["d"];F=c["failureCost"];theta=f/(b+f-d)
    def aut(p):
        a=0 if p<theta else 1 if p>theta else None
        r=b*p if a==0 else f*(1-p)+d*p if a==1 else math.inf
        return r if r<=c["safetyRisk"] else math.inf
    @functools.lru_cache(None)
    def dp(t,B,rows):
        expired=[(i,p,q) for i,p,q in rows if t>=v["jobs"][i]["deadline"]]
        base=sum(min(b*p+F,aut(p)) for i,p,q in expired)
        r=tuple(z for z in rows if t<v["jobs"][z[0]]["deadline"])
        if not r:return base
        best=math.inf
        eligible=[i for i,p,q in r if math.isfinite(aut(p))]
        for k in range(len(eligible)+1):
            for subset in itertools.combinations(eligible,k):
                left=tuple(z for z in r if z[0] not in subset)
                cost=base+sum(aut(p) for i,p,q in r if i in subset)
                if not left:best=min(best,cost);continue
                for oi in [None]+[i for i,p,q in left]:
                    after=tuple(z for z in left if z[0]!=oi)
                    C=cost+len(left)*v["waitCost"]
                    if oi is not None:
                        p=next(p for i,p,q in left if i==oi)
                        C+=v["serviceCost"]+(1-p)*f*v["fp"]+p*(b*v["fn"]+d*(1-v["fn"]))
                    best=min(best,C+dp(t+1,B,after))
                    if B:
                        for qi,p,q in after:
                            if q:continue
                            prob=(1-p)*v["u0"]+p*v["u1"]
                            val=C+v["queryCost"]
                            for y,w,like in [(1,prob,v["u1"]),(0,1-prob,1-v["u1"])]:
                                if w>0:
                                    branch=tuple((i,p*like/w,1) if i==qi else (i,p,q) for i,p,q in after)
                                    val+=w*dp(t+1,B-1,branch)
                            best=min(best,val)
        return best
    return dp(0,v["budget"],tuple((i,j["p"],0) for i,j in enumerate(v["jobs"])))
def audit(c,r):
    benchmark=r["jointBenchmark"];near(exact(c,benchmark["input"]),benchmark["value"])
    ref=sorted(v["id"] for v in r["outcomes"][0]["events"])
    agents={a["name"]:a for a in c["pomdpAgents"]};ops={a["name"]:a for a in c["operatorSpec"]}
    bookings=events=0
    for row,o in zip(r["summary"],r["outcomes"]):
        ev=o["events"];N=len(ev);events+=N;assert N==row["N"];assert sorted(v["id"] for v in ev)==ref;assert len(set(ref))==N
        ledger=o["resourceLedger"]["bookings"];bookings+=len(ledger)
        state={name:dict(t=0,tokens=a.get("initialTokens",a.get("capacity",30)),slots=[0.]*a.get("slots",1)) for name,a in agents.items()}
        per={};observed={}
        for q in ledger:
            a=agents[q["agent"]];s=state[q["agent"]];start=q["start"];end=q["end"];assert start>=s["t"]-1e-10
            tok=min(a.get("capacity",30),s["tokens"]+a.get("refill",0)*(start-s["t"]))
            near(tok,q["tokensBefore"]);assert tok+1e-9>=q["units"];near(q["tokensAfter"],max(0,tok-q["units"]))
            near(end-start,a["delay"]*c["queueAcqTick"]);assert s["slots"][q["slot"]]<=start+1e-9;near(q["ready"],end+a.get("cooldown",0))
            assert all(end<=l+1e-9 or start>=h-1e-9 for l,h in a.get("busy",[]))
            s.update(t=start,tokens=q["tokensAfter"]);s["slots"][q["slot"]]=q["ready"]
            z=per.setdefault(q["id"],[c["queueInfoBudget"],c["queueInfoQueries"],{}]);z[0]-=q["units"];z[1]-=1;z[2][q["agent"]]=z[2].get(q["agent"],0)+1
            assert z[0]>=0 and z[1]>=0 and z[2][q["agent"]]<=min(a.get("quota",30),30 if c["pomdpRepeat"] else 1)
            assert (z[0],z[1],z[2][q["agent"]])==(q["requestBudget"],q["requestQueries"],q["requestCount"])
            if q["measured"]:observed.setdefault(q["id"],[]).append(q)
        if not N:continue
        counts=dict.fromkeys(["automatic","served","timeout","rejected"],0);decision=task=wait=fail=acq=info=sojourn=units=queries=sw=qw=wasted=0
        for e in ev:
            counts[e["outcome"]]+=1;near(e["slaDeadline"],e["t"]+c["queueSla"]);assert e["t"]-1e-9<=e["handoff"]<=e["finish"]+1e-9 and e["finish"]<=e["slaDeadline"]+1e-9
            near(e["sojourn"],e["finish"]-e["t"]);sojourn+=e["sojourn"]
            decision+=loss(c,e["action"],e["x"]);wait+=c["queueWaitCost"]*e["wait"]
            if e["outcome"] in ("timeout","rejected"):fail+=c["failureCost"]
            if e["outcome"]=="served" or e.get("phase")=="service":task+=ops[e["operator"]]["cost"]
            if e["outcome"]=="timeout":
                if e.get("phase")=="service":sw+=1;wasted+=e["processingTime"];near(e["finish"],e["slaDeadline"])
                else:qw+=1;near(e["finish"],min(e["handoff"]+c["deadline"],e["slaDeadline"]))
            q=observed.get(e["id"],[]);h=[v for v in e.get("queryHistory",[]) if v.get("kind")!="wait"]
            assert len(q)==len(h)==e.get("queries",0)
            for x,y in zip(q,h):assert x["agent"]==y["agent"];near(x["end"],e["t"]+y["tick"]*c["queueAcqTick"])
            acq+=sum(agents[v["agent"]]["cost"] for v in h);units+=sum(v["units"] for v in q);queries+=len(q)
            info+=e.get("informationDelay",0)/c["queueAcqTick"]*c["waitCost"]
            if e["outcome"]=="automatic":
                lo,hi=e["lo"],e["hi"];theta=c["f"]/(c["b"]+c["f"]-c["d"])
                assert (e["action"]==0 and hi<theta and c["b"]*hi<=c["safetyRisk"]+1e-9) or (e["action"]==1 and lo>theta and c["f"]+(c["d"]-c["f"])*lo<=c["safetyRisk"]+1e-9)
        staff=sum(v["activeHours"]*ops[v["operator"]]["hourly"] for v in r["operatorStats"] if v["policy"]==o["policy"])
        for k,v in dict(decisionLoss=decision,taskCost=task,waitLoss=wait,failureLoss=fail,staffCost=staff,acquisitionCost=acq,informationWaitLoss=info,meanSojourn=sojourn,sourceUnits=units,queries=queries,serviceTimeout=sw,queueTimeout=qw,wastedProcessing=wasted,coverage=counts["automatic"],served=counts["served"],timeout=counts["timeout"],rejected=counts["rejected"],loss=decision+task+wait+fail+staff+acq+info).items():near(row[k],v/N)
    return events,bookings
if __name__=="__main__":
    n=events=bookings=better=0;by={};diff=[]
    for line in open(sys.argv[1],encoding="utf-8"):
        q=json.loads(line);c=q["c"];r=q["result"];a,b=audit(c,r);events+=a;bookings+=b;n+=1
        if not r["summary"][0]["N"]:continue
        fixed,feedback,deadline=r["summary"][1:];delta=deadline["loss"]-feedback["loss"];diff.append(delta);better+=delta<0
        key=str(c["queueSla"]);v=by.setdefault(key,dict(n=0,delta=0.,failureDelta=0.,serviceTimeout=0.,queries=0.,better=0));v["n"]+=1;v["delta"]+=delta;v["failureDelta"]+=deadline["failed"]-feedback["failed"];v["serviceTimeout"]+=deadline["serviceTimeout"];v["queries"]+=deadline["queries"];v["better"]+=delta<0
    for v in by.values():
        for k in ("delta","failureDelta","serviceTimeout","queries"):v[k]/=v["n"]
    print("E2.29_INDEPENDENT "+json.dumps(dict(configurations=n,policyRuns=4*n,events=events,bookings=bookings,exactBenchmarks=n,better=better,meanDelta=statistics.mean(diff) if diff else None,bySla=by)))
