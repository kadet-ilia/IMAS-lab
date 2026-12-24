"""Independent arithmetic and fixed-design gate check; not a second POMDP scheduler."""
import gzip, json, math, sys
from pathlib import Path
from collections import defaultdict, Counter

def close(x,y):
    if x is None or y is None:
        assert x is y, (x,y)
    else:
        assert math.isfinite(x) and math.isfinite(y) and abs(x-y)<=1e-8*max(1,abs(x),abs(y)), (x,y)

def ratio(n,d):
    return n/d if d else None

def main(folder):
    folder=Path(folder)
    summary=json.loads((folder/"summary.json").read_text())
    records=json.loads((folder/"records.json").read_text())
    protocol=summary["protocol"]
    loads=(.6,1,1.4); deadlines=(.1,.25,.6); stresses=("nominal","compound")
    candidates=tuple(f"{r}/{p}" for r in ("A","AB","ABR-reserve","ABR-permanent") for p in ("fixed-0.35","fixed-0.65","fixed-0.95","deadline"))
    limits={"coverage":.25,"failureAll":.15,"endFN":.25,"endFP":.20,"slaSuccess":.85,"lossIncludingDrain":2.5}
    low={"coverage","slaSuccess"}
    key=lambda u:(u["phase"],u["load"],u["sla"],u["stress"],u["rep"])
    expected={(phase,l,d,s,r) for phase in ("pilot","confirm") for l in loads for d in deadlines for s in stresses for r in range(protocol[phase])}
    assert protocol["root"]==(202612101 if (protocol["pilot"],protocol["confirm"])==(12,64) else 202612091)
    assert all(r["unit"]["root"]==protocol["root"] for r in records)
    lookup={key(r["unit"]):r for r in records}
    assert len(records)==len(lookup)==len(expected) and set(lookup)==expected and summary["complete"]
    seen=set(); totals=Counter(); samples=defaultdict(list)
    with gzip.open(folder/"ledgers.jsonl.gz","rt",encoding="utf-8") as f:
        for line in f:
            r=json.loads(line);u=r["unit"];k=key(u);p=r["policy"];pid=p["id"];m=p["metrics"];es=p["events"];N=r["N"];c=r["fixture"]["c"]
            assert k in expected and pid in candidates and (k,pid) not in seen;seen.add((k,pid))
            saved=next(v["metrics"] for v in lookup[k]["policies"] if v["id"]==pid);assert saved==m
            measured={v["id"]:v for v in r["fixture"]["stream"] if c["queueWarmup"]<=v["t"]<c["queueHorizon"]}
            assert len(es)==N==len(measured)==m["N"] and {e["id"] for e in es}==set(measured)
            auto=[e for e in es if e["outcome"]=="automatic"]; served=[e for e in es if e["outcome"]=="served"]; failed=[e for e in es if e["outcome"] in ("timeout","rejected")]
            decisions=auto+served; assert len(decisions)+len(failed)==N
            for e in es:
                assert e["x"] in (0,1) and e["t"]==measured[e["id"]]["t"] and e["finish"]>=e["t"]
                close(e["slaDeadline"],e["t"]+u["sla"])
                if e in decisions: assert e["action"] in (0,1) and e["finish"]<=e["slaDeadline"]+1e-8
            ontime=[e for e in decisions if e["finish"]<=e["slaDeadline"]+1e-10]
            close(m["coverage"],ratio(len(auto),N));close(m["failureAll"],ratio(len(failed),N));close(m["slaSuccess"],ratio(len(ontime),N))
            close(m["timelyCorrect"],ratio(sum(e["x"]==e["action"] for e in ontime),N))
            for x,metric in ((1,"timelyCorrectThreat"),(0,"timelyCorrectBenign")):
                close(m[metric],ratio(sum(e["x"]==x and e["action"]==x for e in ontime),sum(e["x"]==x for e in es)))
            close(m["endFN"],ratio(sum(e["x"]==1 and e["action"]==0 for e in decisions)+sum(e["x"]==1 for e in failed),sum(e["x"]==1 for e in es)))
            close(m["endFP"],ratio(sum(e["x"]==0 and e["action"]==1 for e in decisions),sum(e["x"]==0 for e in es)))
            ops={o["name"]:o for o in c["operatorSpec"]}
            loss=sum(c["b"]*e["x"] if e["action"]==0 else c["d"] if e["x"] else c["f"] for e in decisions)+sum(c["b"]*e["x"] for e in failed)
            loss+=sum(ops[e["operator"]]["cost"] for e in served)+sum(e.get("taskCharged",0) for e in failed)
            loss+=sum(c["queueWaitCost"]*e["wait"]+e.get("acquisitionCost",0)+e.get("informationWaitLoss",0) for e in es)+len(failed)*c["failureCost"]+sum(o["activeHours"]*ops[o["operator"]]["hourly"] for o in p["operators"])
            close(m["lossIncludingDrain"],loss/N+p["summary"]["staffDrainCost"] if N else None)
            cap=max(c["b"],c["f"],c["d"])+max(o["cost"] for o in ops.values())+c["queueWaitCost"]*c["deadline"]+c["failureCost"]+(c["queueHorizon"]-c["queueWarmup"]+c["queueSla"])*sum(o["hourly"] for o in ops.values())+c["queueAcqHorizon"]*(c["waitCost"]+max(a["cost"] for a in c["pomdpAgents"]))
            close(m["lossCap"],cap);assert m["unsafe"]==0
            samples[(*k[:4],pid)].append(m);totals.update(policies=1,events=N,bookings=len(p["bookings"]))
    assert len(seen)==len(expected)*len(candidates)
    family=len(loads)*len(deadlines)*len(stresses)*len(candidates)*len(limits)
    h=math.sqrt(math.log(family/protocol["gateAlpha"])/(2*protocol["confirm"]))
    close(protocol["h"],h);assert protocol["gateFamily"]==family
    assert len(summary["groups"])==2*len(loads)*len(deadlines)*len(stresses)*len(candidates)
    for g in summary["groups"]:
        a=samples[(g["phase"],g["load"],g["sla"],g["stress"],g["policy"])]
        n=protocol[g["phase"]];assert len(a)==n
        for gate in g["gates"]:
            k=gate["metric"];cap=a[0]["lossCap"] if k=="lossIncludingDrain" else 1
            known=all(v[k] is not None and 0<=v[k]<=cap+1e-8*max(1,cap) for v in a)
            obs=sum(v[k] for v in a)/n if known else None
            close(gate["observed"],obs);close(gate["cap"],cap)
            margin=(obs-limits[k] if k in low else limits[k]-obs) if known else None
            close(gate["margin"],margin)
            bound=(max(0,obs-cap*h) if k in low else min(cap,obs+cap*h)) if known and g["complete"] and g["phase"]=="confirm" else None
            close(gate["bound"],bound)
            assert gate["empirical"]==(margin>=0 if known else None)
            assert gate["certified"]==((bound>=limits[k] if k in low else bound<=limits[k]) if bound is not None else None)
        assert not (g["status"]=="simulation_bound" and not all(v["certified"] is True for v in g["gates"]))
    # Independently reconstruct pilot selection; no confirm values are used here.
    for d in summary["decisions"]:
        eligible=[]
        for pid in candidates:
            a=[g for g in summary["groups"] if g["phase"]=="pilot" and g["load"]==d["load"] and g["sla"]==d["sla"] and g["policy"]==pid]
            assert len(a)==2
            if all(g["complete"] and g["status"]=="empirical_pass" for g in a):
                eligible.append((max(g["stats"]["lossIncludingDrain"]["mean"] for g in a),pid))
        assert d["pilotEligible"]==len(eligible)
        assert d["selected"]==(min(eligible)[1] if eligible else None)
    print(json.dumps({"independent_arithmetic":True,**totals,"groups":len(summary["groups"]),"pilot_selection":True}))

if __name__=="__main__":
    main(sys.argv[1])
