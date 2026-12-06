"""Independent replay and event audit; no imports from the JavaScript model.
P2a: heap-based planned FCFS completions, generated from stored primitive seeds.
Network: two independent FCFS schedules and exact rational CTMC balance.
Coupled model: independent event/resource/aggregation audit, NOT independent DP/scheduler.
"""
import gzip
import heapq
import json
import math
import statistics
import sys
from collections import Counter, defaultdict
from fractions import Fraction
from pathlib import Path

MASK=(1<<32)-1
def rng(seed):
    x=seed&MASK
    def draw():
        nonlocal x
        x=(x+0x6d2b79f5)&MASK
        z=((x^(x>>15))*(x|1))&MASK
        z=(z^((z+((z^(z>>7))*(z|61)))&MASK))&MASK
        return (((z^(z>>14))&MASK)+.5)/4294967296
    return draw

def arrivals(lam,H,law,r,warm=0,switch=2):
    a=[]
    def seg(lo,hi,rate):
        while True:
            lo-=math.log(r())/rate
            if lo>=hi:return
            a.append(lo)
    if law=="poisson":seg(0,H,lam)
    elif law=="peak":
        W=H-warm;x=warm+W/4;y=warm+3*W/4
        if warm:seg(0,warm,lam)
        seg(warm,x,.5*lam);seg(x,y,1.5*lam);seg(y,H,.5*lam)
    elif law=="mmpp":
        x=0;high=r()<.5
        while x<H:
            y=min(H,x-math.log(r())/switch);seg(x,y,lam*(1.6 if high else .4));x=y;high=not high
    else:raise ValueError(law)
    return a

def close(a,b,eps=1e-8):
    if a is None or b is None:assert a is b,(a,b)
    else:assert math.isclose(a,b,rel_tol=eps,abs_tol=eps),(a,b)

def ratio(a,b):return a/b if b else None
def avg(xs):
    a=[x for x in xs if x is not None]
    return statistics.mean(a) if a else None

def queue_replay(times,services,s,K,start,end):
    available=[(0.,j) for j in range(s)];heapq.heapify(available)
    departure=[];accepted=[];N=B=0
    for t,service in zip(times,services,strict=True):
        while departure and departure[0]<=t:heapq.heappop(departure)
        measured=start<=t<end;N+=measured
        if len(departure)>=K:B+=measured;continue
        free,j=heapq.heappop(available);b=max(free,t);e=b+service
        heapq.heappush(available,(e,j));heapq.heappush(departure,e);accepted.append((t,b,e))
    overlap=lambda a,b:max(0,min(end,b)-max(start,a))
    cohort=[j for j in accepted if start<=j[0]<end];H=end-start
    return dict(N=N,A=len(cohort),B=B,D=sum(start<=e<end for t,b,e in accepted),blocking=ratio(B,N),Lq=sum(overlap(t,b) for t,b,e in accepted)/H,L=sum(overlap(t,e) for t,b,e in accepted)/H,Wq=avg(b-t for t,b,e in cohort),W=avg(e-t for t,b,e in cohort),throughput=sum(start<=e<end for t,b,e in accepted)/H,utilization=sum(overlap(b,e) for t,b,e in accepted)/H/s)

def replay_p2a(config,records):
    seen=set();count=0
    for v in records:
        u=v["unit"];key=(u["load"],u["arrival"],u["service"],u["rep"]);assert key not in seen;seen.add(key)
        a=arrivals(v["lambda"],config["q2Horizon"],u["arrival"],rng(v["aseed"]),config["q2Warmup"],config["q2Switch"]);r=rng(v["sseed"]);b=[]
        for _ in a:
            x,y=r(),r();mu=v["mu"];b.append(1/mu if u["service"]=="deterministic" else -math.log(x)/(mu if u["service"]=="exponential" else mu/(.25 if y<.5 else 1.75)))
        o=queue_replay(a,b,v["s"],v["K"],config["q2Warmup"],config["q2Horizon"])
        for k,x in o.items():close(x,v["observed"][k])
        count+=o["N"]
    return count

def tandem_replay(c,jobs):
    start,end=c["start"],c["end"];K1,K2=c["K1"],c["K2"];q1=[];q2=[];last1=last2=0.;stage1=[];stage2=[];out={};counts=dict(reject1=0,lost2=0,auto=0,served=0)
    for j in jobs:
        t=j["t"];idx=j["id"]
        while q1 and q1[0]<=t:heapq.heappop(q1)
        if len(q1)>=K1:out[idx]=("reject1",t);continue
        d=max(t,last1)+j["s1"];last1=d;heapq.heappush(q1,d);stage1.append((j,d))
    for j,d in stage1:
        if not j["route"]:out[j["id"]]=("auto",d);continue
        while q2 and q2[0]<=d:heapq.heappop(q2)
        if len(q2)>=K2:out[j["id"]]=("lost2",d);continue
        e=max(d,last2)+j["s2"];last2=e;heapq.heappush(q2,e);stage2.append((d,e));out[j["id"]]=("served",e)
    for j in jobs:
        if start<=j["t"]<end:counts[out[j["id"]][0]]+=1
    N=sum(counts.values());overlap=lambda a,b:max(0,min(end,b)-max(start,a));H=end-start
    return dict(N=N,counts=counts,loss=ratio(counts["reject1"]+counts["lost2"],N),L1=sum(overlap(j["t"],d) for j,d in stage1)/H,L2=sum(overlap(d,e) for d,e in stage2)/H,throughput=sum(k in ("auto","served") and start<=t<end for k,t in out.values())/H,out=out)

def tandem_ref(c):
    Q=Fraction;lam,mu1,mu2,p=map(lambda x:Q(str(x)),(c["lambda"],c["mu1"],c["mu2"],c["route"]));K1,K2=c["K1"],c["K2"];states=[(i,j) for i in range(K1+1) for j in range(K2+1)];n=len(states);idx={v:i for i,v in enumerate(states)};A=[[Q(0) for _ in range(n+1)] for _ in states]
    for k,(i,j) in enumerate(states):
        edges=[]
        if i<K1:edges.append(((i+1,j),lam))
        if i:
            if j<K2:edges.extend([((i-1,j+1),mu1*p),((i-1,j),mu1*(1-p))])
            else:edges.append(((i-1,j),mu1))
        if j:edges.append(((i,j-1),mu2))
        for dest,rate in edges:A[idx[dest]][k]+=rate;A[k][k]-=rate
    A[-1]=[Q(1)]*(n+1)
    for k in range(n):
        pivot=next(i for i in range(k,n) if A[i][k]);A[k],A[pivot]=A[pivot],A[k];z=A[k][k];A[k]=[v/z for v in A[k]]
        for i in range(n):
            if i!=k and A[i][k]:z=A[i][k];A[i]=[x-z*y for x,y in zip(A[i],A[k],strict=True)]
    probs=[a[-1] for a in A];E=lambda f:sum(v*f(i,j) for v,(i,j) in zip(probs,states,strict=True));reject=E(lambda i,j:i==K1);lost=mu1*p*E(lambda i,j:i>0 and j==K2)/lam;auto=mu1*(1-p)*E(lambda i,j:i>0)/lam;served=mu2*E(lambda i,j:j>0)/lam
    assert reject+lost+auto+served==1
    return dict(loss=float(reject+lost),throughput=float(lam*(auto+served)),p=list(map(float,probs)))

def audit_network(v,refs):
    c=v["config"];r=tandem_replay(c,v["jobs"]);o=v["observed"]
    for k in ("N","loss","L1","L2","throughput"):close(r[k],o[k])
    assert r["counts"]==o["counts"] and o["balances"]==[0,0]
    assert len(v["events"])==o["N"] and len({e["id"] for e in v["events"]})==o["N"]
    for e in v["events"]:
        kind,t=r["out"][e["id"]];assert kind==e["outcome"];close(t,e["finish"])
    k=tuple(c[x] for x in ("lambda","mu1","mu2","K1","K2","route"))
    if k not in refs:refs[k]=tandem_ref(c)
    z=refs[k]
    for k in ("loss","throughput"):close(z[k],v["reference"][k])
    for a,b in zip(z["p"],v["reference"]["p"],strict=True):close(a,b)
    return o["N"]

def audit_coupled(v):
    f=v["fixture"];c=f["c"];N=v["N"];stream={j["id"]:j for j in f["stream"]};ids={j["id"] for j in stream.values() if c["queueWarmup"]<=j["t"]<c["queueHorizon"]};assert len(ids)==N
    bookings=0
    for p in v["policies"]:
        es=p["events"];m=p["metrics"];s=p["summary"];assert len(es)==N and {e["id"] for e in es}==ids
        auto=[e for e in es if e["outcome"]=="automatic"];served=[e for e in es if e["outcome"]=="served"];failed=[e for e in es if e["outcome"] in ("rejected","timeout")];decisions=auto+served
        assert len(decisions)+len(failed)==N
        theta=c["f"]/(c["b"]+c["f"]-c["d"]);ops={o["name"]:o for o in c["operatorSpec"]}
        for e in es:
            j=stream[e["id"]];close(e["t"],j["t"]);assert e["xArrival"]==j["x"] and e["x"] in (0,1);close(e["slaDeadline"],e["t"]+c["queueSla"])
            assert 0<=e["lo"]<=e["hi"]<=1 and e["t"]<=e["handoff"]<=e["finish"] and e["wait"]>=0
            if e["outcome"] in ("automatic","served"):assert e["finish"]<=e["slaDeadline"]+1e-8 and e["action"] in (0,1)
            if e["outcome"]=="automatic":
                a=0 if e["hi"]<theta and c["b"]*e["hi"]<=c["safetyRisk"] else 1 if e["lo"]>theta and c["f"]+(c["d"]-c["f"])*e["lo"]<=c["safetyRisk"] else 2
                assert e["action"]==a
            if e["outcome"]=="served":assert e["operator"] in ops and e["wait"]<=c["deadline"]+1e-8
        close(m["coverage"],ratio(len(auto),N));close(m["failureAll"],ratio(len(failed),N));close(m["slaSuccess"],ratio(len(decisions),N))
        for x,field in ((1,"endFN"),(0,"endFP")):
            num=sum(e["x"]==x and e["action"]!=x for e in decisions)+(sum(e["x"]==1 for e in failed) if x else 0)
            close(m[field],ratio(num,sum(e["x"]==x for e in es)))
        for x,field in ((1,"arrivalEndFN"),(0,"arrivalEndFP")):
            num=sum(e["xArrival"]==x and e["action"]!=x for e in decisions)+(sum(e["xArrival"]==1 for e in failed) if x else 0)
            close(m[field],ratio(num,sum(e["xArrival"]==x for e in es)))
        if "timelyCorrect" in m:close(m["timelyCorrect"],ratio(sum(e["action"]==e["x"] and e["finish"]<=e["slaDeadline"]+1e-10 for e in decisions),N))
        for x,k in ((1,"timelyCorrectThreat"),(0,"timelyCorrectBenign")):close(m[k],ratio(sum(e["x"]==x and e["action"]==x for e in decisions),sum(e["x"]==x for e in es)))
        close(m["Wq"],avg(e["wait"] for e in served));close(m["queries"],ratio(sum(e.get("queries",0) for e in es),N))
        decision=sum(c["b"]*e["x"] if e["action"]==0 else c["d"] if e["x"] else c["f"] for e in decisions)+sum(c["b"]*e["x"] for e in failed)
        costs=dict(decisionLoss=decision,taskCost=sum(ops[e["operator"]]["cost"] for e in served)+sum(e.get("taskCharged",0) for e in failed),waitLoss=sum(c["queueWaitCost"]*e["wait"] for e in es),failureLoss=len(failed)*c["failureCost"],staffCost=sum(o["activeHours"]*ops[o["operator"]]["hourly"] for o in p["operators"]),acquisitionCost=sum(e.get("acquisitionCost",0) for e in es),informationWaitLoss=sum(e.get("informationWaitLoss",0) for e in es))
        for k,z in costs.items():close(s[k],ratio(z,N))
        close(m["lossIncludingDrain"],sum(costs.values())/N+s["staffDrainCost"] if N else None)
        assert not N or 0<=s["staffDrainCost"]<=max(0,s["drainEnd"]-c["queueHorizon"])*sum(o["hourly"] for o in ops.values())/N+1e-8
        sources={a["name"]:a for a in c["pomdpAgents"]};states={k:[a["initialTokens"],0,[0]*a["slots"]] for k,a in sources.items()};req=defaultdict(Counter)
        for q in p["bookings"]:
            a=sources[q["agent"]];z=states[q["agent"]];j=stream[q["id"]]
            assert j["t"]-1e-8<=q["start"]<=q["end"]<=j["t"]+c["queueSla"]+1e-8 and q["start"]>=z[1]-1e-8
            before=min(a["capacity"],z[0]+a["refill"]*(q["start"]-z[1]));close(before,q["tokensBefore"]);assert before+1e-8>=q["units"] and z[2][q["slot"]]<=q["start"]+1e-8
            close(q["tokensAfter"],before-q["units"]);close(q["end"]-q["start"],a["delay"]*c["queueAcqTick"]);close(q["ready"],q["end"]+a["cooldown"]);z[0]=q["tokensAfter"];z[1]=q["start"];z[2][q["slot"]]=q["ready"]
            z=req[q["id"]];z["units"]+=q["units"];z["queries"]+=1;z[q["agent"]]+=1;assert z["units"]<=c["queueInfoBudget"] and z["queries"]<=c["queueInfoQueries"] and z[q["agent"]]<=1
            close(q["requestBudget"],c["queueInfoBudget"]-z["units"]);close(q["requestQueries"],c["queueInfoQueries"]-z["queries"]);close(q["requestCount"],z[q["agent"]])
        for e in es:close(e.get("queries",0),req[e["id"]]["queries"])
        bookings+=len(p["bookings"])
    return len(v["policies"]),N*len(v["policies"]),bookings

def verify_grid(full,name):
    z=json.loads((full/(name+".json")).read_text());audit={"pilot":Counter(),"confirm":Counter()};groups=defaultdict(list);blocks=defaultdict(list);seen=set()
    with gzip.open(full/(name+".jsonl.gz"),"rt",encoding="utf-8") as f:
        for line in f:
            v=json.loads(line);u=v["unit"];key=json.dumps(u,sort_keys=True);assert key not in seen;seen.add(key)
            assert u["root"]==z["protocol"]["root"]
            p,n,b=audit_coupled(v);audit[u["phase"]].update(policies=p,events=n,bookings=b)
            cell=f'{u["load"]}|{str(u["outage"]).lower()}|{u["quality"]}|{u["sla"]}'
            for q in v["policies"]:groups[(u["phase"],cell,q["id"])].append(q["metrics"])
            if u["phase"]=="confirm":blocks[u["rep"]].append({q["id"]:q["metrics"] for q in v["policies"]})
    for phase in ("pilot","confirm"):
        for k,v in z["audit"][phase].items():assert audit[phase][k]==v
        section=z["pilot"] if phase=="pilot" else z["confirmation"]
        for g in section["groups"]:
            a=groups[(phase,g["cell"],g["id"])]
            for k,s in g["stats"].items():close(s["mean"],avg(v.get(k) for v in a))
        for row in section["rows"]:
            a=[g for g in section["groups"] if g["id"]==row["id"]];assert len(a)==16
            assert row["empiricalCells"]==sum(g["empirical"] for g in a) and row["certifiedCells"]==sum(g["certified"] for g in a)
            for k,v in row["worst"].items():
                vals=[g["stats"][k]["mean"] for g in a];close(v,(min if k in ("coverage","slaSuccess") else max)(vals))
    eligible=sorted((r for r in z["pilot"]["rows"] if r["complete"] and r["worst"]["lossIncludingDrain"] is not None),key=lambda r:(r["empiricalCells"]!=16,r["worst"]["lossIncludingDrain"],r["id"]))
    assert z["selected"]==(eligible[0]["id"] if eligible else None)
    for h in z["effects"]:
        k=h["metric"];ds=[]
        for a in blocks.values():
            vals=[v[z["selected"]][k]-v[z["baseline"]][k] for v in a if v[z["selected"]][k] is not None and v[z["baseline"]][k] is not None]
            if len(vals)==16:ds.append(statistics.mean(vals))
        close(h["mean"],avg(ds))
    return dict(policies=sum(a["policies"] for a in audit.values()),events=sum(a["events"] for a in audit.values()),bookings=sum(a["bookings"] for a in audit.values()),selected=z["selected"])

def verify(p2a,full):
    aconfig=json.loads((p2a/"config.json").read_text());ar=json.loads((p2a/"records.json").read_text());an=replay_p2a(aconfig,ar)
    confirm=json.loads((full/"p2a-confirm.json").read_text());cr=json.loads((full/"p2a-confirm-records.json").read_text());cn=replay_p2a(confirm["config"],cr)
    lookup={(v["unit"]["load"],v["unit"]["arrival"],v["unit"]["service"],v["unit"]["rep"]):v["observed"] for v in cr}
    for t in confirm["tests"]:
        ds=[lookup[(t["load"],*t["a"],i)][t["metric"]]-lookup[(t["load"],*t["b"],i)][t["metric"]] for i in range(confirm["config"]["q2Reps"])];close(statistics.mean(ds),t["mean"])
    summary=json.loads((full/"summary.json").read_text());refs={};seen=set();groups=defaultdict(list);blocks=defaultdict(list);audit=Counter();networks=defaultdict(list)
    with gzip.open(full/"records.jsonl.gz","rt",encoding="utf-8") as f:
        for line in f:
            v=json.loads(line);u=v["unit"];key=json.dumps(u,sort_keys=True);assert key not in seen;seen.add(key)
            if u["kind"]=="queueNetworkP2":
                audit["networkRuns"]+=1;audit["networkArrivals"]+=audit_network(v,refs);networks[f'{u["load"]}|{u["route"]}'].append(v["observed"]);continue
            p,n,b=audit_coupled(v);audit.update(policies=p,events=n,bookings=b)
            cell=f'{u["load"]}|{"outage" if u["outage"] else "normal"}|{u["quality"]}|{u["sla"]}'
            for z in v["policies"]:groups[(u["phase"],cell,z["id"])].append(z["metrics"])
            if u["phase"]=="confirm":blocks[u["rep"]].append({z["id"]:z["metrics"] for z in v["policies"]})
    assert len(seen)==summary["expected"]==summary["completed"] and summary["complete"]
    for k,v in json.loads((full/"audit.json").read_text()).items():assert audit[k]==v
    for g in summary["groups"]:
        a=groups[(g["phase"],g["cell"],g["policy"])];assert len(a)==g["n"]
        for k,z in g["stats"].items():close(z["mean"],avg(v.get(k) for v in a))
        for gate in g["gates"]:
            k=gate["metric"];close(gate["observed"],avg(v[k] for v in a))
            if gate["bound"] is not None:
                cap=max(v["lossCap"] for v in a) if k=="lossIncludingDrain" else 1
                expected=max(0,gate["observed"]-cap*summary["protocol"]["h"]) if gate["direction"]=="min" else min(cap,gate["observed"]+cap*summary["protocol"]["h"])
                close(expected,gate["bound"])
    for h in summary["hypotheses"]:
        ds=[statistics.mean(z[h["a"]][h["metric"]]-z[h["b"]][h["metric"]] for z in a) for a in blocks.values() if len(a)==16];close(statistics.mean(ds),h["mean"])
    for g in summary["networks"]:
        for k,z in g["stats"].items():close(z["mean"],avg(v[k] for v in networks[g["cell"]]))
    grid=verify_grid(full,"reserve");hysteresis=verify_grid(full,"reserve-hysteresis")
    print(json.dumps(dict(reserve=grid,hysteresis=hysteresis,p2aRuns=len(ar),p2aArrivals=an,confirmationRuns=len(cr),confirmationArrivals=cn,networkReferenceCases=len(refs),**audit,status="passed")))

if __name__=="__main__":verify(Path(sys.argv[1]),Path(sys.argv[2]))
