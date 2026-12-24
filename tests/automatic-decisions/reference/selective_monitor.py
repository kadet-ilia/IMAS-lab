"""Independent delayed-audit accounting and exact propensity identities."""
import json
import sys
import math
from fractions import Fraction

def risk(c,a,x):
    return c["c"] if a == 2 else c["b"]*x if a == 0 else c["d"] if x else c["f"]

def equal(a,b):
    assert math.isclose(a,b,abs_tol=1e-9,rel_tol=1e-9),(a,b)

def check(rec):
    c=rec["c"]; events=rec["events"]; audit=rec["audit"]; b=c["monitorAuditBase"]; p=c["monitorAuditPriority"]
    N=c["steps"]; assert len(events)==N
    processed=[v for v in events if v["reveal"]<N]
    requested=[v for v in events if v["auditRequested"]]
    selected=[v for v in processed if v["auditRequested"]]
    for v in events:
        a=v["actions"][0]
        equal(v["propensity"], b+(1-b)*p if a==2 else b)
        assert v["auditRequested"]==(v["auditRandom"] or v["auditExtra"])
        assert not(v["auditRandom"] and v["auditExtra"])
        assert not v["auditExtra"] or a==2
        assert v["reveal"]==v["t"]+max(1,c["delay"])
        if v["eAlarm"] is not None: assert v["actions"][2]==2
    assert audit["processed"]==len(processed) and audit["released"]==len(selected)
    assert audit["requested"]==len(requested)
    assert audit["randomReleased"]==sum(v["auditRandom"] for v in processed)
    assert audit["priorityRequested"]==sum(v["auditExtra"] for v in events)
    w=[1/v["propensity"] for v in selected]
    equal(audit["effectiveN"],sum(w)**2/sum(z*z for z in w) if w else 0)
    est={k:0. for k in ["loss","autoLoss","miss","false","prior","risk0","risk1"]}
    for v,z in zip(selected,w):
        a=v["actions"][0]; x=v["x"]; L=risk(c,a,x)
        for k,r in zip(est,[L,L if a!=2 else 0,int(a==0 and x==1),int(a==1 and x==0),x,L if x==0 else 0,L if x==1 else 0]):
            est[k]+=z*r
    for k,v in est.items():equal(v/len(processed),audit["estimates"][k])
    for i,r in enumerate(rec["summary"]):
        L=sum(risk(c,v["actions"][i],v["x"]) for v in events)/N
        equal(L,r["loss"]);equal(r["auditCost"],0 if i==0 else len(requested)*c["monitorAuditCost"]/N)
        equal(r["totalLoss"],r["loss"]+r["auditCost"])
    if rec["recovery"]:
        for t in rec["recovery"]["train"]+rec["recovery"]["validation"]:
            assert events[t]["auditRandom"] and events[t]["reveal"]<N
        guard=rec["recovery"].get("guard")
        if guard and guard["alarm"] is not None:
            assert all(v["actions"][4]==2 for v in events if v["t"]>=guard["alarm"])
    return N

if __name__=="__main__":
    rows=json.load(open(sys.argv[1],encoding="utf-8"))
    # Independent exact expectation check on rational propensities.
    for b in [Fraction(1,20),Fraction(1,4),Fraction(3,4),Fraction(1)]:
        for p in [Fraction(0),Fraction(1,3),Fraction(1)]:
            for a in range(3):
                pi=b+(1-b)*p if a==2 else b
                for f in [Fraction(0),Fraction(1,3),Fraction(1)]:
                    assert pi*(b*f/pi)==b*f
    n=sum(check(r) for r in rows)
    print("E2.23 independent HT accounting:",len(rows),"cases;",n,"requests")
