"""Independent verification and fail-closed aggregation of the original 13-direction E2.50 plan."""
import hashlib
import json
import math
import sys
from pathlib import Path
from collections import Counter, defaultdict
from final_campaign_audit import audit_row, finite
from importlib import import_module

PLAN_FILE=Path(__file__).resolve().parents[3]/"research"/"E2"/"results"/"E2_50_CONFIRMATION_PLAN.json"
PLAN_BYTES=PLAN_FILE.read_bytes()
PLAN=json.loads(PLAN_BYTES)
PLAN_HASH=hashlib.sha256(PLAN_BYTES).hexdigest()
D={v["block"]:v for v in PLAN["directions"]}
REF={"prior":"prior_shift_reference","dependence":"hierarchy_reference","mnar":"mnar_transport_reference","contamination":"robust_sources_reference","bounds":"event_certificates_reference"}
VARIABLE={"interaction":{"prior"},"long":{"longNodes","longShift"},"queue":{"jqStaffCost","riskLimit"}}
EPS=1e-8
def sha(data):return hashlib.sha256(data).hexdigest()
def seed(block,i,j=None):
    k=list(D).index(block)
    index=1500000000+k*2048+i if j is None else k*80000000+4096*(i*D[block]["units"]+j)
    return ((PLAN["root"]+(index+1)*0x9e3779b9)&0xffffffff) or 1
def check_plan():
    assert len(D)==13 and sum(d["configurations"] for d in D.values())==5120==PLAN["baseConfigurations"]
    assert sum(d["configurations"]*d["units"] for d in D.values())==112640==PLAN["calculationUnits"]
    assert len({seed(b,i,j) for b,d in D.items() for i in range(d["configurations"]) for j in range(d["units"])})==112640
def matrix():
    check_plan()
    n=PLAN["shardSize"]
    return {"include":[dict(block=b,first=i,last=i+n) for b,d in D.items() for i in range(0,d["configurations"],n)]}
def equal(a,b):
    if isinstance(a,(int,float)) and isinstance(b,(int,float)):return abs(a-b)<=1e-12*max(1,abs(b))
    return a==b
def basic(row,m):
    b,i,j,c=row["block"],row["i"],row["j"],row["config"]
    assert b==m["block"] and m["first"]<=i<m["last"] and 0<=j<m["units"]
    base=json.loads(row["baseJSON"])
    assert sha(row["baseJSON"].encode())==row["baseHash"] and base["seed"]==seed(b,i) and c["seed"]==seed(b,i,j)
    assert c.keys()==base.keys()
    for k in c:
        if k not in VARIABLE.get(b,set())|{"seed"}:assert c[k]==base[k],(b,i,j,k)
    if b=="interaction":assert equal(c["prior"],base["prior"]*.7+.3*(j+1)/11)
    if b=="long":assert c["longNodes"]==100+250*(j%5) and equal(c["longShift"],0 if j<5 else max(.02,base["longShift"]))
    if b=="queue":assert equal(c["jqStaffCost"],.025+.05*(j%15)) and c["riskLimit"]==(1 if j<15 else 1.8)
    finite(row)
    return base
def specialist_metrics(row):
    b=row["block"];r=row["result"];s=r["summary"]
    for v in s:
        for k in ("coverage","fn","fp","posteriorMass","violation"):
            if v.get(k) is not None:assert -EPS<=v[k]<=1+EPS,(b,k,v[k])
        if v.get("loss") is not None:assert v["loss"]>=-EPS
    if b=="prior":
        scope=r["conditionsByDesign"];event=r["calibrationIncluded"] and r["ranges"][2]["contains"]
        chosen=s[-1]
        if scope and event and r["selected"] is not None:
            # Independent validation is itself random. Retain observed failures,
            # do not confuse calibration inclusion with all validation events.
            mismatch=max(chosen["fn"]-chosen["fnUpper"],chosen["fp"]-chosen["fpUpper"],chosen["coverageLower"]-chosen["coverage"],chosen["loss"]-chosen["lossUpper"])
        else:mismatch=None
        values=dict(in_scope=int(scope),calibration_and_prior_contained=int(event),selected=int(r["selected"] is not None),selected_bound_exceedance=int(mismatch is not None and mismatch>EPS),prior_interval_unavailable=int(r["ranges"][2]["range"] is None))
        # Empty identified set is a valid negative result, not a zero-valued loss.
        if r["ranges"][2]["range"] is not None:
            values.update(posterior_gain=s[4]["posteriorMass"]-s[0]["posteriorMass"],loss_gain=s[0]["loss"]-s[4]["loss"])
        return values
    if b=="dependence":
        scope=r["scope"];event=r["fitIncluded"] and r["jointIncluded"]
        if scope and event:
            assert not r["intersectionsEmpty"] and s[4]["posteriorMass"]>=1-EPS and s[4]["violation"]<=EPS
            assert s[4]["coverage"]+EPS>=max(s[2]["coverage"],s[3]["coverage"])
        return dict(in_scope=int(scope),contained=int(event),intersection_empty=int(r["intersectionsEmpty"]),coverage_gain=s[4]["coverage"]-s[2]["coverage"],loss_gain=s[2]["loss"]-s[4]["loss"],width_gain=s[2]["width"]-s[4]["width"],violation=int(s[4]["violation"]>EPS))
    if b=="mnar":
        scope=r["scope"];event=r["calibrationIncluded"] and r["compatible"]
        if scope and event:
            assert s[4]["posteriorMass"]>=1-EPS and s[4]["violation"]<=EPS and s[4]["coverage"]+EPS>=max(v["coverage"] for v in s[1:4])
        return dict(in_scope=int(scope),contained_and_compatible=int(event),coverage_gain=s[4]["coverage"]-s[1]["coverage"],loss_gain=s[1]["loss"]-s[4]["loss"],width_gain=s[1]["width"]-s[4]["width"],violation=int(s[4]["violation"]>EPS))
    if b=="contamination":
        scope=r["scope"];event=all(r["included"]) and r["compatible"]
        if scope and event:
            assert s[3]["posteriorMass"]>=1-EPS and s[3]["violation"]<=EPS and s[3]["coverage"]+EPS>=max(s[1]["coverage"],s[2]["coverage"])
        return dict(in_scope=int(scope),contained_and_compatible=int(event),coverage_gain=s[3]["coverage"]-s[1]["coverage"],loss_gain=s[1]["loss"]-s[3]["loss"],width_gain=s[1]["width"]-s[3]["width"],violation=int(s[3]["violation"]>EPS))
    if b=="bounds":
        n=r["feasibleCounts"];assert n[0]<=n[1]<=n[2]
        return dict(in_scope=int(r["scope"]),calibration_contained=int(r["calibrationIncluded"]),feasible_validation=int(n[0]>0),feasible_event=int(n[1]>0),feasible_weighted=int(n[2]>0),candidate_gain=n[2]-n[0],observed_bound_exceedance=int(bool(r["mismatches"])))
    raise AssertionError(b)
def audit(folder):
    check_plan()
    folder=Path(folder);m=json.loads((folder/"manifest.json").read_text());b=m["block"];d=D[b]
    assert m["schema"]=="imas-e250-original-shard-v1" and m["planHash"]==PLAN_HASH and m["root"]==PLAN["root"] and m["unitType"]==d["unitType"]
    assert 0<=m["first"]<m["last"]<=d["configurations"] and 1<=m["units"]<=d["units"]
    raw_hash=hashlib.sha256();seen=set();seeds=set();bases={};physical={};stats=Counter();counts=Counter();by_config=defaultdict(Counter);by_count=defaultdict(Counter);batch=[];refs=Counter();max_error=0.
    def flush():
        nonlocal max_error
        if not batch:return
        z=import_module(REF[b]).verify(batch)
        assert z["cases"]==len(batch)
        for k,v in z.items():
            if k in ("cases","checks","lp_calls","model_probes","compared_probes","skipped_incompatible_groups"):refs[k]+=int(v)
        max_error=max(max_error,z.get("max_absolute_error",0.))
        batch.clear()
    with (folder/"units.jsonl").open("rb") as f:
        for line in f:
            raw_hash.update(line);row=json.loads(line);i,j=row["i"],row["j"]
            try:
                base=basic(row,m)
                assert (i,j) not in seen and row["config"]["seed"] not in seeds
                seen.add((i,j));seeds.add(row["config"]["seed"])
                bases.setdefault(i,row["baseHash"]);assert bases[i]==row["baseHash"]
                model=base.copy();model.pop("seed")
                ph=sha(json.dumps(model,sort_keys=True,separators=(",",":"),allow_nan=False).encode())
                physical.setdefault(i,ph);assert physical[i]==ph
                if b in REF:
                    values=specialist_metrics(row)
                    batch.append({"config":row["config"],**row["result"]})
                    if len(batch)>=16:flush()
                else:values=audit_row(row)
                for k,v in values.items():
                    assert isinstance(v,(int,float)) and math.isfinite(v),(b,k,v)
                    stats[k]+=v;counts[k]+=1;by_config[i][k]+=v;by_count[i][k]+=1
            except Exception as e:raise AssertionError(f"{b} configuration={i} unit={j}") from e
    flush()
    assert raw_hash.hexdigest()==m["sha256"]
    assert len(seen)==m["calculationUnits"]==(m["last"]-m["first"])*m["units"]
    assert len(set(bases.values()))==len(set(physical.values()))==m["baseConfigurations"]==m["last"]-m["first"]
    if b in REF:assert refs["cases"]==len(seen)
    return dict(**{**m,"schema":"imas-e250-original-audit-v1"},configHashes=[physical[i] for i in sorted(physical)],unitSeeds=sorted(seeds),metricSums=dict(stats),metricCounts=dict(counts),configurationMeans=[dict(i=i,metrics={k:v/by_count[i][k] for k,v in by_config[i].items()}) for i in sorted(by_config)],referenceCounts=dict(refs),referenceMaxAbsoluteError=max_error)
def aggregate(root):
    check_plan();root=Path(root)
    expected={(v["block"],v["first"]):v for v in matrix()["include"]}
    found=set();seeds=set();physical=set();out={b:{"sum":Counter(),"count":Counter(),"means":[],"references":Counter(),"maxError":0.} for b in D};hashes={}
    for file in sorted(root.glob("e250-original-*/audit.json")):
        a=json.loads(file.read_text());m=json.loads((file.parent/"manifest.json").read_text());b=a["block"];d=D[b];key=b,a["first"];v=expected[key]
        if b=="prior":
            assert a["metricCounts"]["prior_interval_unavailable"]==a["calculationUnits"]
            n=a["calculationUnits"]-a["metricSums"]["prior_interval_unavailable"]
            assert a["metricCounts"].get("loss_gain",0)==a["metricCounts"].get("posterior_gain",0)==n
        assert key not in found and file.parent.name==f"e250-original-{b}-{v['first']}"
        assert a["schema"]=="imas-e250-original-audit-v1" and a["planHash"]==PLAN_HASH and a["root"]==PLAN["root"] and a["last"]==v["last"] and a["units"]==d["units"]
        assert a["baseConfigurations"]==PLAN["shardSize"] and a["calculationUnits"]==PLAN["shardSize"]*d["units"]
        assert all(a[k]==m[k] for k in m if k!="schema") and m["schema"]=="imas-e250-original-shard-v1"
        with (file.parent/"units.jsonl").open("rb") as f:assert hashlib.file_digest(f,"sha256").hexdigest()==a["sha256"]
        ss=set(a["unitSeeds"]);bb=set(a["configHashes"])
        assert len(ss)==a["calculationUnits"] and len(bb)==a["baseConfigurations"] and not seeds&ss and not physical&bb
        assert ss=={seed(b,i,j) for i in range(v["first"],v["last"]) for j in range(d["units"])}
        assert [x["i"] for x in a["configurationMeans"]]==list(range(v["first"],v["last"]))
        seeds.update(ss);physical.update(bb);found.add(key);hashes[file.parent.name]=a["sha256"]
        z=out[b];z["sum"].update(a["metricSums"]);z["count"].update(a["metricCounts"]);z["means"].extend(a["configurationMeans"]);z["references"].update(a["referenceCounts"]);z["maxError"]=max(z["maxError"],a["referenceMaxAbsoluteError"])
    assert found==set(expected) and len(seeds)==112640 and len(physical)==5120
    blocks={}
    for b,z in out.items():
        d=D[b];assert len(z["means"])==d["configurations"]
        # Configuration-level descriptive contrasts; never pool nested levels as independent evidence.
        by=defaultdict(list)
        for x in z["means"]:
            for k,v in x["metrics"].items():by[k].append(v)
        blocks[b]={**d,"calculationUnits":d["configurations"]*d["units"],"metrics":{k:dict(sum=z["sum"][k],n=z["count"][k],mean=z["sum"][k]/z["count"][k]) for k in z["sum"]},"configurationMetrics":{k:dict(n=len(v),mean=sum(v)/len(v),minimum=min(v),maximum=max(v),positive=sum(x>EPS for x in v),negative=sum(x< -EPS for x in v),zero=sum(abs(x)<=EPS for x in v)) for k,v in by.items()},"referenceCounts":dict(z["references"]),"referenceMaxAbsoluteError":z["maxError"]}
    return dict(schema="imas-e250-original-summary-v1",planHash=PLAN_HASH,root=PLAN["root"],baseConfigurations=5120,calculationUnits=112640,shards=len(found),blocks=blocks,hashes=hashes,computationalAudit=True,scientificAcceptance=False,operationalApproval=False,scope="Fixed synthetic design; configuration-level descriptive metrics; separate native evidence and independent review required.")
if __name__=="__main__":
    mode=sys.argv[1]
    result=matrix() if mode=="matrix" else audit(sys.argv[2]) if mode=="audit" else aggregate(sys.argv[2]) if mode=="aggregate" else None
    assert result is not None
    print(json.dumps(result,ensure_ascii=False,allow_nan=False,separators=(",",":")))
