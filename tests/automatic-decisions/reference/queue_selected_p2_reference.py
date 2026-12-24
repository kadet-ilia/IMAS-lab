"""Independent arithmetic verification of frozen P2e archives and optional raw replay.
Not an independent scheduler. Uses the independent P2b/c event/resource audit only
for raw records, never for compact archive calculation.
"""
import gzip
import json
import math
import sys
from pathlib import Path
from statistics import fmean

ROOT = Path(__file__).resolve().parents[3] / "research" / "E2" / "results"
FIELDS = ("rep","seed","events","bookings","N","n0","n1","unsafe","lossCap","coverage","failureAll","endFN","endFP","slaSuccess","lossIncludingDrain","timelyCorrect")
LIMITS = {"coverage":.25,"failureAll":.15,"endFN":.25,"endFP":.20,"slaSuccess":.85,"lossIncludingDrain":2.5}
LOW = {"coverage","slaSuccess"}
SELECTED = ((.6,.25,"ABR-permanent/deadline"),(.6,.6,"ABR-reserve/fixed-0.95"),(1,.25,"ABR-permanent/deadline"),(1,.6,"ABR-reserve/deadline"),(1.4,.25,"ABR-permanent/deadline"),(1.4,.6,"ABR-permanent/deadline"))
N=2048
SEED=202612151
ALPHA=.025
FAMILY=72

def close(a,b):
    if a is None or b is None:
        assert a is b, (a,b)
    else:
        assert math.isfinite(a) and math.isfinite(b) and abs(a-b)<=1e-8*max(1,abs(a),abs(b)), (a,b)

def read(part):
    a=json.loads((ROOT/"selected-p2"/f"cell-{part:02}.json").read_text())
    l,d,p=SELECTED[part//2]
    u={"kind":"queueSelectedConfirm","phase":"confirm","load":l,"sla":d,"policy":p,"stress":("nominal","compound")[part%2],"root":SEED}
    assert a["part"]==part and a["root"]==SEED and a["reps"]==N and a["cell"]==u and tuple(a["fields"])==FIELDS and len(a["rows"])==N
    rows=[dict(zip(FIELDS,r,strict=True)) for r in a["rows"]]
    for i,r in enumerate(rows):
        seed=(SEED+(10001+i*32)*0x9e3779b9)&0xffffffff
        assert r["rep"]==i and r["seed"]==(seed or 1)
        assert r["N"]==r["events"]==r["n0"]+r["n1"] and min(r["N"],r["n0"],r["n1"],r["bookings"])>=0 and r["unsafe"]==0
        close(r["lossCap"],20+2.3*d)
        if r["N"]:
            close(r["failureAll"]+r["slaSuccess"],1)
            assert 0<=r["timelyCorrect"]<=r["slaSuccess"]+1e-10
    assert a["audit"]=={"policies":N,"events":sum(r["events"] for r in rows),"bookings":sum(r["bookings"] for r in rows)}
    return a,rows

def archive():
    p=json.loads((ROOT/"E2_QUEUE_P2_SELECTED_RESULTS.json").read_text())
    assert p["complete"] and p["completed"]==p["expected"]==N*12
    h=math.sqrt(math.log(FAMILY/ALPHA)/(2*N));close(p["protocol"]["h"],h)
    assert p["protocol"]["family"]==FAMILY and len(p["groups"])==12
    counts={"policies":0,"events":0,"bookings":0};passed=[]
    for part in range(12):
        a,rows=read(part);g=p["groups"][part]
        for k in ("load","sla","stress","policy"):assert g[k]==a["cell"][k]
        assert g["n"]==N
        for k,v in a["audit"].items():counts[k]+=v
        for gate in g["gates"]:
            k=gate["metric"];limit=LIMITS[k];cap=20+2.3*g["sla"] if k=="lossIncludingDrain" else 1
            close(gate["limit"],limit);close(gate["cap"],cap)
            values=[];defined=[];empty=0
            for r in rows:
                x=r[k];missing=r["N"]==0 or k=="endFN" and r["n1"]==0 or k=="endFP" and r["n0"]==0
                if missing:
                    assert x is None;empty+=1;x=0 if k in LOW else cap
                else:
                    assert x is not None;defined.append(x)
                assert math.isfinite(x) and 0<=x<=cap+1e-8
                values.append(x)
            obs=fmean(values);bound=max(0,obs-cap*h) if k in LOW else min(cap,obs+cap*h)
            close(obs,gate["observed"]);close(bound,gate["bound"]);close(gate["observedDefined"]["mean"],fmean(defined) if defined else None)
            assert gate["emptyPessimistic"]==empty and gate["observedDefined"]["n"]==len(defined)
            yes=bound>=limit if k in LOW else bound<=limit
            assert gate["certified"]==yes
            passed.append(yes)
        assert g["status"]==("simulation_bound" if all(passed[-6:]) else "empirical_pass" if all(x["empirical"] for x in g["gates"]) else "empirical_violation")
    assert len(passed)==FAMILY and all(p["audit"][k]==v for k,v in counts.items())
    for i,d in enumerate(p["decisions"]):
        assert d["gatesPassed"]==sum(passed[12*i:12*i+12]) and d["totalGates"]==12
    print(json.dumps({"compact_archive_verified":True,**counts,"bounds":len(passed),"passed":sum(passed)}))

def raw(folder,part):
    # Existing independent event arithmetic, M6 and resource-booking checks.
    from queue_full_p2_reference import audit_coupled
    a,rows=read(part)
    folder=Path(folder);seen=set();totals=[0,0,0]
    with gzip.open(folder/"ledgers.jsonl.gz","rt",encoding="utf-8") as f:
        for line in f:
            r=json.loads(line);u=r["unit"];rep=u["rep"];assert 0<=rep<N and rep not in seen;seen.add(rep)
            assert {k:v for k,v in u.items() if k!="rep"}==a["cell"]
            p=r["policy"];m=p["metrics"];assert m==r["metrics"] and p["id"]==u["policy"]
            saved=rows[rep]
            assert r["seed"]==saved["seed"] and r["N"]==saved["N"]
            for k in FIELDS[4:]:close(m[k],saved[k])
            values=audit_coupled({"fixture":r["fixture"],"N":r["N"],"policies":[p]})
            assert values==(1,saved["events"],saved["bookings"])
            totals=[x+y for x,y in zip(totals,values)]
    assert len(seen)==N and totals==[a["audit"][k] for k in ("policies","events","bookings")]
    print(json.dumps({"raw_shard_verified":part,"policies":totals[0],"events":totals[1],"bookings":totals[2]}))

if __name__=="__main__":
    if len(sys.argv)==1:archive()
    elif len(sys.argv)==3:raw(sys.argv[1],int(sys.argv[2]))
    else:raise SystemExit("usage: queue_selected_p2_reference.py [raw_directory cell_index]")
