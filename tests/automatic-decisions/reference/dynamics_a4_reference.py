"""Independent primary-event verification of A4 analytical summaries.
No model optimality or scientific/operational acceptance is inferred.
"""
import json
import math
import sys
from pathlib import Path
from dynamics_p2_reference import check_record, near

def check_case(case):
    c=case["config"]
    for r in case["records"]:
        check_record(c,r)
    records={r["unit"]["rep"]:r for r in case["records"] if r["unit"]["shift"]==1}
    for entry in case["analyses"]:
        name=entry["policy"]; data=entry["analytics"]
        for pair in data["pairs"]:
            r=records[pair["rep"]]
            j=next(i for i,v in enumerate(r["summary"]) if v["policy"]==name)
            cumulative=0.0
            for b in pair["points"]:
                rows=r["events"][b["start"]:b["end"]]
                delta=math.fsum(e["totalLosses"][j]-e["totalLosses"][0] for e in rows)
                cumulative+=delta
                near(b["excessLoss"],delta/len(rows))
                near(b["cumulativeExcess"],cumulative)
        for ep in data["episodes"]:
            r=records[ep["rep"]]
            j=next(i for i,v in enumerate(r["summary"]) if v["policy"]==name)
            rows=r["events"][ep["changeAt"]:ep["horizon"]]
            near(ep["excessLoss"],math.fsum(e["totalLosses"][j]-e["totalLosses"][0] for e in rows))
            assert ep["violationRequests"]==sum(e["riskViolation"][j] for e in rows)
        for w in data["withdrawalCosts"]:
            r=records[w["rep"]]
            j=next(i for i,v in enumerate(r["summary"]) if v["policy"]==name)
            rows=[e for e in r["events"] if (e["phase"] in ("train","validate","exhausted"))==(w["phase"]=="withdrawn")]
            assert w["n"]==len(rows)
            near(w["loss"],math.fsum(e["totalLosses"][j] for e in rows))
            near(w["control"],math.fsum(e["totalLosses"][0] for e in rows))
            near(w["excess"],w["loss"]-w["control"])
        first={}
        for ep in sorted(data["recoveryEpisodes"],key=lambda e:(e["rep"],e["changeAt"])):
            first.setdefault(ep["rep"],ep)
        assert data["bounds"]["n"]==len(first)
        for p in data["bounds"]["points"]:
            yes=no=0
            t=p["t"]
            for ep in first.values():
                elapsed=None if ep.get("confirmedAt") is None else ep["confirmedAt"]-ep["changeAt"]
                horizon=ep["horizon"]-ep["changeAt"]
                if ep["status"] in ("observed","first_observed") and elapsed is not None and elapsed<=t:
                    yes+=1
                elif horizon>=t and (ep["status"]=="right_censored" or ep["status"]=="observed" and elapsed is not None and elapsed>t):
                    no+=1
            n=len(first)
            assert (p["confirmed"],p["knownNotConfirmed"],p["unknown"])==(yes,no,n-yes-no)
            near(p["lower"],yes/n); near(p["upper"],1-no/n)
        assert data["operationalApproval"] is False
    return len(records),len(case["analyses"])

if __name__=="__main__":
    z=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    counts=[check_case(case) for case in z["cases"]]
    print(json.dumps({"cases":len(counts),"shifted_units":sum(x[0] for x in counts),"policies":sum(x[1] for x in counts),"scope":"independent_primary_event_and_aggregate_verification","passed":True}))
