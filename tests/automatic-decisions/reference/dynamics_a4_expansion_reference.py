"""Independent arithmetic, stream, and finite-tree checks for the A4 pilot.
No claim of independent policy fitting, field validation, or confirmation.
"""
import json
import math
import sys
from pathlib import Path
from dynamics_p2_reference import model, schedule, random32, posterior, near

def tracking_law(c,t):
    result=[]
    for g,b in enumerate(c["target"]):
        z=t+(g*c["period"]/(2*len(c["target"])) if c["kind"]=="multiblock" else 0)
        wave=0 if c["kind"]=="stationary" else int(math.floor(z/c["period"])%2!=0) if c["kind"]=="switch" else .5-.5*math.cos(2*math.pi*z/c["period"])
        a=c["amplitude"]*wave; j=(g+len(b)//2)%len(b)
        result.append([(1-a)*v+a*(i==j) for i,v in enumerate(b)])
    return result

def tracking(z):
    c=z["config"]; schedule_=z["schedule"]; laws=[tracking_law(c,t) for t in range(c["steps"]+1)]
    assert len(schedule_)==c["steps"] and sum(schedule_)<=c["budget"]
    assert sum(schedule_)==z["totalPerBlock"] and z["totalAllBlocks"]==sum(schedule_)*len(c["target"])
    assert all(0<=m<=c["batch"] and (not m or s+c["delay"]<c["steps"]) for s,m in enumerate(schedule_))
    for row in z["rows"]:
        k=row["gain"]
        for t,r in enumerate(row["trace"]):
            obs=[s for s,m in enumerate(schedule_) if m and s+c["delay"]<t]
            n=len(obs); w=[k*(1-k)**(n-i-1) for i in range(n)]
            mu=[[(1-k)**n*v+math.fsum(w[i]*laws[s][g][j] for i,s in enumerate(obs)) for j,v in enumerate(b)] for g,b in enumerate(c["initial"])]
            bias=math.fsum((v-laws[t][g][j])**2 for g,b in enumerate(mu) for j,v in enumerate(b))
            variance=math.fsum(w[i]**2*math.fsum(1-math.fsum(v*v for v in b) for b in laws[s])/schedule_[s] for i,s in enumerate(obs))
            near(r["bias"],bias);near(r["variance"],variance);near(r["mse"],bias+variance)
            assert r["used"]==sum(schedule_[s] for s in obs)
        near(row["avgMSE"],math.fsum(r["mse"] for r in row["trace"])/len(row["trace"]))
        near(row["sampleMSE"],math.fsum(row["repMSE"])/c["reps"])
    assert z["selectedGain"]==min(z["rows"],key=lambda r:r["avgMSE"])["gain"]

def sample(c,law,r,forced=None):
    prior,drop,q=law
    u=next(r);x=int(u<prior) if forced is None else forced
    full=[]; obs=[]
    for g,n in enumerate(c["groups"]):
        u=next(r);s=0.;j=n
        for i,p in enumerate(q[x][g][:-1]):
            s+=p
            if u<s:j=i;break
        delivered=[i for i in range(n) if next(r)>=drop]
        full.append(j);obs.append([len(delivered),sum(i<j for i in delivered)])
    return x,full,obs

def decision_loss(c,a,x):
    return c["c"] if a==2 else c["b"]*x if a==0 else c["d"] if x else c["f"]

def adaptive(z):
    c=z["config"];n=c["steps"];D=max(1,c["delay"]);W=c["dynWindow"]
    for r in z["records"]:
        stream=random32(r["seeds"]["stream"]);hist_rng=random32(r["seeds"]["history"]);nominal=model(c,0)
        hist=[[(-2*W+i,sample(c,nominal,hist_rng,x)[1]) for i in range(2*W)] for x in range(2)]
        ev=r["events"]; assert len(ev)==n
        updates={u["t"]:u for u in r["updates"]}
        for t,a in enumerate(schedule(c,r["unit"]["shift"],r["seeds"]["regime"])):
            e=ev[t];law=model(c,a);x,full,obs=sample(c,law,stream)
            assert (e["t"],e["x"],e["full"],e["obs"])==(t,x,full,obs)
            near(e["level"],a);near(e["posterior"],posterior(c,law[0],law[2],obs))
            assert e["reveal"]==t+D and e["released"]==max(0,t-D+1)
            if t>=D:
                old=ev[t-D];h=hist[old["x"]];h.pop(0);h.append((t-D,old["full"]))
            if t%c["updateEvery"]==0:
                u=updates[t];assert u["history"]==[[i for i,_ in h] for h in hist]
                distances=[]
                for h in hist:
                    for g,N in enumerate(c["groups"]):
                        old=[sum(v[g]==j for _,v in h[:W]) for j in range(N+1)]
                        new=[sum(v[g]==j for _,v in h[W:]) for j in range(N+1)]
                        distances.append(sum(abs(a-b) for a,b in zip(old,new))/(2*W))
                score=max(distances);near(u["score"],score);assert u["window"]==(W if score>=c["scoreThreshold"] else 2*W)
            p=e["posterior"]; risks=[c["b"]*p,c["f"]+(c["d"]-c["f"])*p,c["c"]]
            for j,act in enumerate(e["actions"]):
                assert act in (0,1,2)
                near(e["decisionLosses"][j],decision_loss(c,act,x))
                near(e["totalLosses"][j],e["decisionLosses"][j]+c["labelCost"]+(e["charges"][j-4] if j>=4 else 0))
                assert e["violation"][j]==int(act!=2 and risks[act]>c["c"]+1e-10)
                near(e["regret"][j],risks[act]-min(risks))
                if j>=4 and e["phases"][j-4] not in ("nominal","admitted"): assert act==2
        for j,s in enumerate(r["summary"]):
            near(s["loss"],math.fsum(e["totalLosses"][j] for e in ev)/n)
            near(s["violation"],sum(e["violation"][j] for e in ev)/n)
            near(s["coverage"],sum(e["actions"][j]!=2 for e in ev)/n)
            near(s["safeCoverage"],s["coverage"]-s["violation"])
            near(s["oracleRegret"],math.fsum(e["regret"][j] for e in ev)/n)
        for g in r["gates"]:
            times=list(range(g["fitAt"]+1,g["fitAt"]+1+c["dynGateN"]))
            assert g["times"]==times and g["at"]==times[-1]+D
            acts=g["gateActions"];xs=[ev[t]["x"] for t in times];assert len(acts)==len(xs)
            n1=sum(xs);n0=len(xs)-n1;fn=sum(x==1 and a==0 for x,a in zip(xs,acts));fp=sum(x==0 and a==1 for x,a in zip(xs,acts))
            m=g["metrics"];bound=g["bound"];level=c["alpha"]/(4*c["dynGateAttempts"]);h=lambda n:math.sqrt(math.log(1/level)/(2*n))
            near(m["loss"],math.fsum(decision_loss(c,a,x) for x,a in zip(xs,acts))/len(xs));near(m["coverage"],sum(a!=2 for a in acts)/len(xs))
            near(bound["loss"],m["loss"]+max(c["b"],c["f"],c["d"],c["c"])*h(len(xs)));near(bound["coverage"],max(0,m["coverage"]-h(len(xs))))
            near(bound["fn"],min(1,fn/n1+h(n1)) if n1 else None);near(bound["fp"],min(1,fp/n0+h(n0)) if n0 else None)
            assert g["accepted"]==(bound["loss"]<=c["dynRiskMax"] and bound["coverage"]>=c["dynCoverageMin"] and bound["fn"] is not None and bound["fn"]<=c["dynFNMax"] and bound["fp"] is not None and bound["fp"]<=c["dynFPMax"])
        if r["alarm"] is not None:
            a=r["alarm"];t=a["t"];ids=list(range(max(0,t-D+1-c["economicWindow"]),max(0,t-D+1)))
            assert a["shadowTimes"]==ids
            value=math.fsum(ev[s]["decisionLosses"][3]-c["c"] for s in ids)/len(ids) if len(ids)==c["economicWindow"] else None
            near(a["economicValue"],value);near(a["economicThreshold"],c["withdrawCost"]/c["economicHorizon"]+c["economicMargin"])
            assert a["economicWithdrawal"]==(value is not None and value>a["economicThreshold"])
    return len(z["records"])

def resource(z):
    c=z["config"]
    # Work with UNNORMALISED state masses along each path, rather than planner beliefs.
    def walk(node,m,t,b,q,units,queries,paid):
        assert node["t"]==t and node["b"]==b and node["q"]==q
        mass=sum(m)
        if node["kind"]=="stop":
            a=node["a"];risk=sum(m[x]*decision_loss(c,a,x) for x in (0,1))
            return [risk+paid*mass,mass*int(a!=2),mass*int(a!=2 and risk>mass*(c["c"]+1e-10)),mass*queries,mass*units,mass*t,mass,units,t]
        j=node["j"];a=c["agents"][j];d=a["delay"];assert t+d<=c["horizon"] and b>=a["units"] and q[j]>0 and not set(range(t,t+d)).intersection(a["busy"])
        for s in range(t,t+d):
            p01=c["shiftP01"] if s>=c["changeAt"] else c["p01"];p10=c["shiftP10"] if s>=c["changeAt"] else c["p10"]
            m=[m[0]*(1-p01)+m[1]*p10,m[0]*p01+m[1]*(1-p10)]
        q=q.copy();q[j]-=1
        probs=[[a["availability"]*(1-a["u0"]),a["availability"]*(1-a["u1"])],[a["availability"]*a["u0"],a["availability"]*a["u1"]],[1-a["availability"]]*2]
        children=[]
        for i,p in enumerate(probs):
            mm=[m[x]*p[x] for x in (0,1)]
            if sum(mm)>0:children.append(walk(node["children"][i],mm,t+d,b-a["units"],q,units+a["units"],queries+1,paid+a["cost"]+c["waitCost"]*d))
        return [math.fsum(v[k] for v in children) for k in range(7)]+[max(v[k] for v in children) for k in (7,8)]
    for r in z["results"]:
        values=walk(r["tree"],[1-c["prior"],c["prior"]],0,c["budget"],[a["quota"] for a in c["agents"]],0,0,0)
        for k,v in zip(["loss","coverage","violation","queries","units","time","mass","maxUnits","maxTime"],values):near(r[k],v)
        assert r["maxUnits"]<=c["budget"] and r["maxTime"]<=c["horizon"]
    near(z["results"][2]["planningValue"],z["results"][2]["loss"])

if __name__=="__main__":
    z=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"));tracking(z["tracking"]);n=sum(adaptive(a) for a in z["adaptive"]);resource(z["resource"])
    sw=z["switching"];near(sw["periodRadius"],(1.5+math.sqrt(2))/2);assert sw["individualRadii"]==[.5,.5]
    print(json.dumps({"tracking_gains":len(z["tracking"]["rows"]),"adaptive_units":n,"resource_policies":len(z["resource"]["results"]),"scope":"independent_closed_form_stream_cost_and_tree_replay","passed":True}))
