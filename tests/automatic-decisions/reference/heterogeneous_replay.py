"""Independent event-calendar replay, E2.29 heterogeneous queue without acquisition.

Exact prescribed inputs. Reconstructs routing, reserve activation, failures,
repair, exclusive queue deadline, decision loss and staffing integrals.
Does not read JS event results until comparison. No claim of independent
reconstruction of the continuous-time information-acquisition optimizer.
"""
import json,math,sys
from collections import Counter

def near(a,b):
    if a is None or b is None:assert a is b,(a,b);return
    assert math.isclose(a,b,abs_tol=2e-8,rel_tol=2e-8),(a,b)
def loss(c,a,x):return c["b"]*x if a==0 else c["d"] if x else c["f"]
def risk(c,o,p):return o["cost"]+(1-p)*c["f"]*o["fp"]+p*(c["b"]*o["fn"]+c["d"]*(1-o["fn"]))
def upper(c,o,v):return max(risk(c,o,v["lo"]),risk(c,o,v["hi"]))
def action(c,v,price):
    theta=c["f"]/(c["b"]+c["f"]-c["d"]);lo,hi=v["lo"],v["hi"];limit=min(price,c["safetyRisk"])
    return 0 if hi<theta and c["b"]*hi<=limit else 1 if lo>theta and c["f"]+(c["d"]-c["f"])*lo<=limit else 2

def replay(c,stream,policy,outages):
    inf=math.inf;start=c["queueWarmup"];end=c["queueHorizon"];H=end-start
    staff=[dict(o=o,active=not policy["dynamic"] or not o["reserve"],ready=inf,down=False,job=None,
                outage=[(v["start"],v["end"]) for v in outages.get(o["name"],[])],
                index=0,activeHours=0.,busyHours=0.,downHours=0.,interruptions=0,activations=0,served=0,errors=0,wait=0.) for o in c["operatorSpec"]]
    waiting=[];events=[];last=0.;area=0.;peak=0
    def measured(v):return start<=v["t"]<end
    def free():return [s for s in staff if s["active"] and not s["down"] and s["job"] is None]
    def integrate(t):
        nonlocal last,area
        dt=max(0,min(t,end)-max(last,start));area+=dt*len(waiting)
        for s in staff:
            if s["active"]:
                s["activeHours"]+=dt
                if s["down"]:s["downHours"]+=dt
                elif s["job"] is not None:s["busyHours"]+=dt
        last=t
    def activate(demand,t):
        if policy["dynamic"] and demand>=c["reserveOn"]:
            for s in staff:
                if s["o"]["reserve"] and not s["active"] and s["ready"]==inf:
                    if c.get("reserveDelay",0)==0:s["active"]=True;s["activations"]+=1
                    else:s["ready"]=t+c["reserveDelay"]
    def release():
        if policy["dynamic"] and len(waiting)<=c["reserveOff"]:
            for s in staff:
                if s["o"]["reserve"] and s["job"] is None:s["active"]=False
    def emit(v,a,outcome,t,w,operator=None,**extra):
        if measured(v):events.append(dict(id=v["id"],t=v["t"],handoff=v["t"],x=v["x"],lo=v["lo"],hi=v["hi"],price=v["price"],outcome=outcome,finish=t,wait=w,action=a,operator=operator,**extra))
    def fill(t):
        while waiting:
            if not free():activate(len(waiting),t)
            candidates=free()
            if not candidates:break
            j=next((i for i,v in enumerate(waiting) if v["hi"]>=c["priorityThreshold"]),0) if c["queuePriority"] else 0
            v=waiting.pop(j)
            def score(s):return upper(c,s["o"],v)+(c["feedbackGain"]/s["o"]["rate"] if waiting else 0)
            s=candidates[0]
            if policy["skill"]:
                for candidate in candidates[1:]:
                    a,b=score(candidate),score(s)
                    if a<b-1e-12 or abs(a-b)<=1e-12 and candidate["o"]["rate"]>s["o"]["rate"]:s=candidate
            work=v["work"]/s["o"]["rate"]
            s["job"]=dict(v=v,start=t,done=t+work,work=work,remaining=None,wait=t-v["t"])
        release()
    def finish(s,t):
        j=s["job"];v=j["v"];o=s["o"];a=int(v["error"]>=o["fn"]) if v["x"] else int(v["error"]<o["fp"])
        if measured(v):
            s["served"]+=1;s["errors"]+=a!=v["x"];s["wait"]+=j["wait"]
            emit(v,a,"served",t,j["wait"],o["name"],service=t-j["start"],processingTime=j["work"],interruptionTime=max(0,t-j["start"]-j["work"]))
        s["job"]=None
    def outage_at(s):
        return s["outage"][s["index"]][int(s["down"])] if s["index"]<len(s["outage"]) else inf
    def change(s,t):
        j=s["job"]
        if s["down"]:
            s["down"]=False;s["index"]+=1
            if j:j["done"]=t+j["remaining"];j["remaining"]=None
        else:
            s["down"]=True
            if j:j["remaining"]=max(0,j["done"]-t);j["done"]=inf;s["interruptions"]+=1
    def advance(to):
        while True:
            candidates=[s["job"]["done"] for s in staff if s["job"]]+[s["ready"] for s in staff]+[outage_at(s) for s in staff]
            if waiting:candidates.append(waiting[0]["t"]+c["deadline"])
            t=min(candidates,default=inf)
            if not math.isfinite(t) or t>to:break
            integrate(t)
            for s in staff:
                if s["job"] and s["job"]["done"]<=t:finish(s,t)
            for s in staff:
                while outage_at(s)<=t:change(s,t)
            for s in staff:
                if s["ready"]<=t:s["ready"]=inf;s["active"]=True;s["activations"]+=1
            while waiting and waiting[0]["t"]+c["deadline"]<=t:
                v=waiting.pop(0);emit(v,0,"timeout",t,t-v["t"])
            fill(t)
        if math.isfinite(to):integrate(to)
    for row in stream:
        v=dict(row);t=v["t"];advance(t)
        active=[s for s in staff if s["active"] and not s["down"]]
        capacity=sum(s["o"]["rate"] for s in active)
        w=0 if free() else (len(waiting)+1)/capacity if capacity>0 else c["deadline"]
        if policy["skill"]:
            eligible=active or [s for s in staff if s["active"]]
            price=min(upper(c,s["o"],v) for s in eligible)+c["queueWaitCost"]*w+c["feedbackGain"]*w
        else:price=c["c"]+(c["feedbackGain"]*w if policy["feedback"] else 0)
        v["price"]=price;a=action(c,v,price)
        if a!=2:emit(v,a,"automatic",t,0.)
        else:
            if not free():activate(len(waiting)+1,t)
            if free():waiting.append(v);fill(t)
            elif len(waiting)>=c["queueCapacity"]:emit(v,0,"rejected",t,0.)
            elif c["deadline"]==0:emit(v,0,"timeout",t,0.)
            else:waiting.append(v);fill(t)
            release()
        if start<=t<end:peak=max(peak,len(waiting))
    advance(end);advance(inf)
    events.sort(key=lambda v:v["id"]);N=len(events);assert N==sum(measured(v) for v in stream)
    ct=Counter(v["outcome"] for v in events);staffHours=sum(s["activeHours"] for s in staff);busyHours=sum(s["busyHours"] for s in staff)
    dl=sum(loss(c,v["action"],v["x"]) for v in events)
    task=sum(s["served"]*s["o"]["cost"] for s in staff)
    wait=c["queueWaitCost"]*sum(v["wait"] for v in events)
    fail=c["failureCost"]*(ct["rejected"]+ct["timeout"])
    staffcost=sum(s["activeHours"]*s["o"]["hourly"] for s in staff)
    metrics=dict(N=N,coverage=ct["automatic"]/N,escalation=(N-ct["automatic"])/N,served=ct["served"]/N,rejected=ct["rejected"]/N,timeout=ct["timeout"]/N,failed=(ct["rejected"]+ct["timeout"])/N,
        loss=(dl+task+wait+fail+staffcost)/N,decisionLoss=dl/N,taskCost=task/N,waitLoss=wait/N,failureLoss=fail/N,staffCost=staffcost/N,
        miss=sum(v["action"]==0 and v["x"]==1 for v in events)/N,false=sum(v["action"]==1 and v["x"]==0 for v in events)/N,
        Lq=area/H,rho=busyHours/staffHours,meanStaff=staffHours/H,meanAvailableStaff=(staffHours-sum(s["downHours"] for s in staff))/H,
        peakQ=peak,interruptions=sum(s["interruptions"] for s in staff),meanPrice=sum(v["price"] for v in events)/N,
        Wq=sum(s["wait"] for s in staff)/ct["served"] if ct["served"] else None,
        meanService=sum(v["service"] for v in events if v["outcome"]=="served")/ct["served"] if ct["served"] else None)
    return events,metrics,staff
def audit(v):
    count=0;fields=0;outcomes=Counter()
    for policy,result in zip(v["policies"],v["results"]):
        events,metrics,staff=replay(v["c"],v["stream"],policy,v["outages"])
        recorded=sorted(result["events"],key=lambda v:v["id"])
        assert len(events)==len(recorded)
        for e,w in zip(events,recorded):
            for k,value in e.items():
                if isinstance(value,(float,int)):near(value,w[k])
                else:assert value==w[k],(k,value,w[k])
                fields+=1
            outcomes[e["outcome"]]+=1
        for k,value in metrics.items():near(value,result["summary"][k]);fields+=1
        for s,w in zip(staff,result["operators"]):
            assert s["o"]["name"]==w["operator"]
            for k in ("activeHours","busyHours","downHours","interruptions","activations","served","errors"):near(s[k],w[k]);fields+=1
        count+=len(events)
    return dict(events=count,fields=fields,**outcomes)
if __name__=="__main__":
    n=0;tot=Counter()
    for line in open(sys.argv[1],encoding="utf-8"):
        v=json.loads(line);tot.update(audit(v));n+=1
    r=dict(configurations=n,policyRuns=4*n,**tot)
    print("E2.35_QUEUE "+json.dumps(r))
    if len(sys.argv)>2:
        with open(sys.argv[2],"x",encoding="utf-8") as f:json.dump(r,f)
