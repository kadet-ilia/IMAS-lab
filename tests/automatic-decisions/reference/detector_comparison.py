"""Independent finite-horizon rank and delayed policy arithmetic audit."""
import json, math, sys
from scipy.stats import beta

def near(a,b):
    assert math.isclose(a,b,abs_tol=1e-9,rel_tol=1e-9),(a,b)

def loss(c,a,x):
    return c["c"] if a==2 else c["b"]*x if a==0 else c["d"] if x else c["f"]

def check(obj):
    c=obj["c"]; N=c["steps"]; rs=obj["records"]; alpha=c["alarmAlpha"]; L=max(c["b"],c["f"],c["d"],c["c"])
    for k in range(0,len(rs),2):
        a,b=rs[k:k+2]
        assert a["thresholds"]==b["thresholds"] and a["nullRuns"]==b["nullRuns"]
        assert a["seed"]==b["seed"] and a["testSeed"]==b["testSeed"]
    for r in rs:
        seeds=[r["seed"],r["testSeed"]]+r["nullSeeds"]
        assert len(set(seeds))==len(seeds)
        for k,t in enumerate(r["thresholds"]):
            n=len(r["nullRuns"]); rank=math.ceil((n+1)*(1-alpha))
            assert t["rank"]==rank
            if rank>n: assert t["threshold"] is None
            else:
                near(t["threshold"],sorted(row[k] for row in r["nullRuns"])[rank-1])
                near(t["level"],(n+1-rank)/(n+1))
        if "events" in r:
            assert len(r["events"])==N
            for v in r["events"]:
                assert v["released"]==max(0,v["t"]-max(1,c["delay"])+1)
                for k,phase in enumerate(v["phases"]):
                    if phase not in ["nominal","admitted"]: assert v["actions"][k+1]==2
            for k,z in enumerate(r["summary"]):
                near(z["loss"],sum(loss(c,v["actions"][k],v["x"]) for v in r["events"])/N)
                near(z["coverage"],sum(v["actions"][k]!=2 for v in r["events"])/N)
                near(z["miss"],sum(v["actions"][k]==0 and v["x"]==1 for v in r["events"])/N)
                near(z["false"],sum(v["actions"][k]==1 and v["x"]==0 for v in r["events"])/N)
        for d in r["detectors"]:
            if d["gateAt"] is not None:
                g=d["gate"]; assert len(g)==c["detectorGateN"] and d["gateAt"]>d["fitAt"]>d["alarm"]
                near(d["gateLower"],sum(g)/len(g)-L*math.sqrt(math.log(10/c["alpha"])/(2*len(g))))
                assert (d["phase"]=="admitted")== (d["gateLower"]>=c["detectorMinGain"])
    for row in obj["summary"]:
        if row["policy"]=="Фиксированная M6": continue
        n=row["reps"]; p=row["falseAlarm"]; k=round(n*p); a=c["alpha"]/15
        near(row["falseAlarmUpper"],1 if k==n else beta.ppf(1-a,k+1,n-k))
        if row["powerLower"] is not None:
            k=round(n*row["detectionRate"])
            near(row["powerLower"],0 if not k else beta.ppf(a,k,n-k+1))
    return len(rs),sum(len(r.get("events",[])) for r in rs)

if __name__=="__main__":
    data=[json.loads(line) for line in open(sys.argv[1],encoding="utf-8")]
    a=[check(r) for r in data]
    print("E2.25 independent audit:",len(data),"configurations;",sum(x[0] for x in a),"units;",sum(x[1] for x in a),"full events")
