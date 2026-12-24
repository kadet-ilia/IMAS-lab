"""Calibration input checks and temporal holdout comparison; no operational certification."""
import argparse
import json
import math
from collections import defaultdict
from pathlib import Path
from statistics import fmean

RATES=("coverage","failureAll","slaSuccess","timelyCorrect","endFN","endFP")
METRICS=RATES+("lossIncludingDrain","arrivalRate")
OUTCOMES={"automatic","served","rejected","timeout"}
def require(ok,msg):
    if not ok: raise ValueError(msg)
def finite(v): return type(v) in (float,int) and math.isfinite(v)
def avg(a): return fmean(a) if a else None
def ratio(n,d): return n/d if d else None

def validate(data):
    require(data.get("schema")=="imas-queue-field-1","schema")
    require(data.get("source") in ("observed","synthetic"),"source")
    split=data.get("splitTime");require(finite(split),"splitTime")
    blocks=data.get("blocks");require(isinstance(blocks,list) and len(blocks)>=4,"at least four blocks")
    ids=set();event_ids=set();end=None;parts={"train":[],"holdout":[]}
    for b in sorted(blocks,key=lambda x:x["start"]):
        bid=b.get("id");a,z=b.get("start"),b.get("end")
        require(isinstance(bid,str) and bid and bid not in ids,"block id")
        ids.add(bid)
        require(finite(a) and finite(z) and a<z and (end is None or a>=end),"nonoverlapping observation windows")
        end=z
        require(z<=split or a>=split,"block crosses frozen split")
        require(b.get("cohortComplete") is True,"complete drained arrival cohort required")
        es=b.get("events");require(isinstance(es,list),"events")
        for e in es:
            eid=e.get("id");t,f,d=e.get("arrival"),e.get("finish"),e.get("deadline")
            require(isinstance(eid,str) and eid and eid not in event_ids,"unique pseudonymous event id");event_ids.add(eid)
            require(all(finite(v) for v in (t,f,d)) and a<=t<z and f>=t and d>=t,"event chronology")
            o=e.get("outcome");require(o in OUTCOMES,"outcome")
            x=e.get("truth");require(x is None or type(x) is int and x in (0,1),"reference truth or null")
            if o in ("automatic","served"):
                require(type(e.get("action")) is int and e["action"] in (0,1),"decision action")
            if o=="served":
                require(isinstance(e.get("operator"),str) and e["operator"],"operator identity")
                st=e.get("serviceStart");w=e.get("processingHours")
                require(finite(st) and t<=st<=f,"service start")
                require(w is None or finite(w) and 0<w<=f-st+1e-10,"active processing hours")
            q=e.get("queries",[]);require(isinstance(q,list),"query list")
            for r in q:
                s,qs,qf=r.get("source"),r.get("start"),r.get("finish")
                require(isinstance(s,str) and s and finite(qs) and finite(qf) and t<=qs<=qf<=f+1e-10,"source query chronology")
                require(type(r.get("returned")) is bool,"query delivery")
                for k in ("cost",):
                    require(r.get(k) is None or finite(r[k]) and r[k]>=0,"query cost")
        staff=b.get("operators",[]);require(isinstance(staff,list),"staff")
        seen=set()
        for o in staff:
            name=o.get("id");active,down=o.get("activeHours"),o.get("downHours")
            require(isinstance(name,str) and name and name not in seen,"staff identity");seen.add(name)
            require(finite(active) and finite(down) and 0<=down<=active<=z-a+1e-10,"staff time")
        loss=b.get("totalLossIncludingDrain")
        require(loss is None or finite(loss) and loss>=0 and isinstance(data.get("costVersion"),str) and data["costVersion"],"documented loss convention required")
        parts["train" if z<=split else "holdout"].append(b)
    require(min(map(len,parts.values()))>=2,"at least two independent blocks in each temporal partition")
    return parts

def metrics(b):
    es=b["events"];n=len(es);dec=[e for e in es if e["outcome"] in ("automatic","served")]
    on=[e for e in dec if e["finish"]<=e["deadline"]+1e-10]
    labels_known=all(e.get("truth") in (0,1) for e in es)
    t=[e for e in es if e.get("truth")==1];leg=[e for e in es if e.get("truth")==0]
    return {"N":n,"labelled":sum(e.get("truth") in (0,1) for e in es),"arrivalRate":n/(b["end"]-b["start"]),
      "coverage":ratio(sum(e["outcome"]=="automatic" for e in es),n),
      "failureAll":ratio(n-len(dec),n),"slaSuccess":ratio(len(on),n),
      "timelyCorrect":ratio(sum(e["truth"]==e["action"] for e in on),n) if labels_known else None,
      "endFN":ratio(sum(e["outcome"] not in ("automatic","served") or e["action"]==0 for e in t),len(t)) if labels_known else None,
      "endFP":ratio(sum(e["outcome"] in ("automatic","served") and e["action"]==1 for e in leg),len(leg)) if labels_known else None,
      "lossIncludingDrain":ratio(b["totalLossIncludingDrain"],n) if b.get("totalLossIncludingDrain") is not None else None}

def calibrate(blocks):
    es=[e for b in blocks for e in b["events"]];staff=defaultdict(list);served=defaultdict(list);sources=defaultdict(list)
    for b in blocks:
        for o in b.get("operators",[]):staff[o["id"]].append(o)
    for e in es:
        if e["outcome"]=="served":served[e["operator"]].append(e)
        for q in e.get("queries",[]):sources[q["source"]].append(q)
    operators={}
    for name in sorted(set(staff)|set(served)):
        a=served[name];work=[e["processingHours"] for e in a if finite(e.get("processingHours"))]
        t=[e for e in a if e.get("truth")==1];l=[e for e in a if e.get("truth")==0]
        active=sum(o["activeHours"] for o in staff[name]);down=sum(o["downHours"] for o in staff[name])
        operators[name]={"served":len(a),"processingSamples":len(work),"meanProcessingHours":avg(work),
          "rateEstimate":ratio(len(work),sum(work)),"labelledThreat":len(t),"labelledBenign":len(l),
          "FN":ratio(sum(e["action"]==0 for e in t),len(t)),"FP":ratio(sum(e["action"]==1 for e in l),len(l)),
          "availability":ratio(active-down,active),"staffTelemetryBlocks":len(staff[name])}
    info={name:{"queries":len(a),"delivery":ratio(sum(q["returned"] for q in a),len(a)),
      "meanDelayHours":avg([q["finish"]-q["start"] for q in a]),"meanRecordedCost":avg([q["cost"] for q in a if finite(q.get("cost"))])} for name,a in sources.items()}
    return {"arrivalRate":ratio(len(es),sum(b["end"]-b["start"] for b in blocks)),"operators":operators,"sources":info,"warnings":["Service rate uses completed jobs with observed active processing; censored jobs can bias it.","Operator error estimates are conditional on labelled completed service, not arrival-class errors.","Source delivery and delay are conditional on issued queries."]}

def compare(data,pred=None):
    parts=validate(data);train,holdout=parts["train"],parts["holdout"]
    measured={b["id"]:metrics(b) for b in holdout}
    out={"schema":"imas-queue-field-report-1","source":data["source"],"splitTime":data["splitTime"],
      "trainIds":[b["id"] for b in train],"holdoutIds":list(measured),"calibration":calibrate(train),
      "holdout":measured,"comparison":None,"operationalApproval":False,
      "status":"synthetic_contract_test_only" if data["source"]=="synthetic" else "observed_data_profile_only"}
    if pred is None:return out
    require(pred.get("schema")=="imas-queue-field-predictions-1","prediction schema")
    require(pred.get("splitTime")==data["splitTime"] and set(pred.get("trainIds",[]))==set(out["trainIds"]) and len(pred["trainIds"])==len(train),"calibration/holdout leakage")
    require(isinstance(pred.get("modelDigest"),str) and len(pred["modelDigest"])==64 and all(c in "0123456789abcdef" for c in pred["modelDigest"]),"model digest")
    require(pred.get("costVersion")==data.get("costVersion"),"incompatible loss convention")
    estimates=pred.get("blocks");tolerance=pred.get("tolerances")
    require(isinstance(estimates,dict) and set(estimates)==set(measured),"exact holdout membership")
    require(isinstance(tolerance,dict) and tolerance and set(tolerance)<=set(METRICS),"prespecified tolerances")
    rows=[]
    for k,tol in tolerance.items():
        require(finite(tol) and tol>=0,"tolerance")
        for b,v in measured.items():
            x=estimates[b].get(k);y=v[k]
            require(x is None or finite(x) and x>=0 and (k not in RATES or x<=1),"prediction range")
            error=abs(x-y) if finite(x) and finite(y) else None
            rows.append({"block":b,"metric":k,"observed":y,"predicted":x,"absoluteError":error,"tolerance":tol,"status":"undefined" if error is None else "within_tolerance" if error<=tol else "outside_tolerance"})
    out["comparison"]=rows
    out["status"]="synthetic_contract_test_only" if data["source"]=="synthetic" else "holdout_comparison_not_operational_acceptance"
    out["limitations"]=["The tool cannot establish when predictions were locked; independent timestamped custody is required.","No field acceptance, power analysis, or guarantee of calibration from a tolerance comparison."]
    return out

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("data");parser.add_argument("--predictions");parser.add_argument("--output",required=True)
    a=parser.parse_args();d=json.loads(Path(a.data).read_text(encoding="utf-8"));p=json.loads(Path(a.predictions).read_text(encoding="utf-8")) if a.predictions else None
    r=compare(d,p);Path(a.output).write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding="utf-8");print(r["status"])
if __name__=="__main__":main()
