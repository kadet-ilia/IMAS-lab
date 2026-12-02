"""IoT-23 v1 public Zeek logs -> derived-agent offline replay.

Only four explicitly listed public text logs; no pcap, malware binaries,
network scanning or execution. No fitting on test labels, no class sampling,
no silent row exclusion. Derived agents are fixed rules, not deployed sensors.
"""
import argparse
import collections
import hashlib
import json
import math
from pathlib import Path
import time
import urllib.request

ROOT="https://mcfp.felk.cvut.cz/publicDatasets/IoT-23-Dataset/IndividualScenarios/"
CAPTURES=("8-1","20-1","21-1","42-1")
DOI="https://doi.org/10.5281/zenodo.4743746"
LIMIT=10*1024*1024
AGENTS=[["state_incomplete","state_rejected","no_response"],
        ["short_flow","low_orig_packets","low_resp_packets"]]
FIELDS={"ts","uid","conn_state","duration","orig_pkts","resp_pkts","label"}
def sha(b):return hashlib.sha256(b).hexdigest()
def url(cap):return ROOT+"CTU-IoT-Malware-Capture-"+cap+"/bro/conn.log.labeled"
def acquire(cap,cache,download):
    file=cache/(cap+".log")
    if not file.exists():
        if not download:raise FileNotFoundError(file)
        for i in range(3):
            try:
                req=urllib.request.Request(url(cap),headers={"User-Agent":"IMAS-lab research reproducibility/1.0"})
                with urllib.request.urlopen(req,timeout=40) as r:
                    if not r.geturl().startswith("https://mcfp.felk.cvut.cz/"):raise ValueError("Unexpected source redirect")
                    data=r.read(LIMIT+1)
                if len(data)>LIMIT or not data.startswith(b"#"):raise ValueError("Unexpected log content or size")
                with file.open("xb") as out:out.write(data)
                break
            except (OSError,ValueError) as e:
                if i==2:raise RuntimeError(f"Unable to obtain {cap}: {e}") from e
                time.sleep(2**i)
    if file.stat().st_size>LIMIT:raise ValueError("Source size limit")
    return file.read_bytes()
def number(s):
    if s in ("-","(empty)"):return None
    v=float(s)
    if not math.isfinite(v) or v<0:raise ValueError(f"Invalid numeric value: {s}")
    return v
def agents(r):
    # Every rule emits a bit even if a Zeek feature is unset. An unset
    # feature does not satisfy the rule; it is not an absent agent message.
    state=r["conn_state"];duration=number(r["duration"]);a=number(r["orig_pkts"]);b=number(r["resp_pkts"])
    return [[int(state in {"S0","S1","S2","S3","SH","SHR","OTH"}),int(state in {"REJ","RSTO","RSTR","RSTOS0","RSTRH"}),int(b is not None and b==0)],
            [int(duration is not None and duration<=.1),int(a is not None and a<=2),int(b is not None and b<=1)]]
def parse(data,cap):
    fields=None;rows=[];seen=set();labels=collections.Counter()
    for line_no,line in enumerate(data.decode("utf-8").splitlines(),1):
        if line.startswith("#fields"):
            names=line.split()[1:]
            if not FIELDS.issubset(names) or len(names)!=len(set(names)):raise ValueError("Unexpected Zeek fields")
            if fields is not None and names!=fields:raise ValueError("Field schema changed within capture")
            fields=names;continue
        if not line or line.startswith("#"):continue
        if fields is None:raise ValueError("Missing Zeek fields")
        # In v1, label and detailed-label can share a tab-separated field
        # and are separated by spaces. All selected fields are atomic.
        values=line.split()
        if len(values)!=len(fields):raise ValueError(f"{cap}:{line_no}: field count {len(values)} != {len(fields)}")
        r=dict(zip(fields,values));t=number(r["ts"])
        if t is None or t==0:raise ValueError("Missing timestamp")
        uid=r["uid"]
        if not uid or uid=="-" or uid in seen:raise ValueError("Invalid/duplicate flow UID")
        seen.add(uid)
        label=r["label"]
        if label not in ("Benign","Malicious"):raise ValueError(f"Unexpected binary label {label!r}")
        labels[label]+=1
        rows.append((t,line_no,{"id":cap+"-"+sha(uid.encode())[:24],"incident":"capture-"+cap,"split":"train" if cap==CAPTURES[0] else "test","x":int(label=="Malicious"),"agents":agents(r)}))
    if not rows or len(labels)!=2:raise ValueError(f"Capture {cap} must contain both classes")
    rows.sort(key=lambda r:(r[0],r[1]))
    return rows,{"capture":cap,"url":url(cap),"sha256":sha(data),"bytes":len(data),"rows":len(rows),"labels":dict(labels),"firstTimestamp":rows[0][0],"lastTimestamp":rows[-1][0]}
def prepare(cache,download=False):
    allrows=[];sources=[];trainN=None
    for cap in CAPTURES:
        rows,meta=parse(acquire(cap,cache,download),cap)
        if sources and meta["firstTimestamp"]<sources[-1]["firstTimestamp"]:raise ValueError("Unexpected capture start ordering")
        sources.append(meta);allrows.extend(r[2] for r in rows)
        if cap==CAPTURES[0]:trainN=len(rows)
    if len(allrows)>50000:raise ValueError("External-v1 row limit")
    N=len(allrows)
    for i,r in enumerate(allrows,1):
        r["time"]=i
        r["labelTime"]=trainN if r["split"]=="train" else N+1
    common=dict(reference=DOI,labelMethod="Original binary labels of IoT-23 v1; retrospective expert labeling, not verified ground truth")
    head={"schema":"imas-e2-external-v1","groups":[3,3],"agentIds":AGENTS,"evaluationAt":N+1,
          "provenance":{"kind":"semi_synthetic","independentSource":True,
           "train":dict(name="IoT-23 v1 capture 8-1",collection="2018-07-31 capture; replay calibration",**common),
           "test":dict(name="IoT-23 v1 captures 20-1, 21-1, 42-1",collection="Later separate captures 2018-10 / 2019-01; replay holdout",**common),
           "mapping":"Six fixed flow-summary rules, two groups; no IP/label/UID/incident as input. Offline ordered replay, time is row rank, labelTime is simulated retrospective availability. Agents are derived, not independent deployed sensors."}}
    return head,allrows,{"datasetId":"iot23-v1-four-captures-derived-v1","reference":DOI,"sources":sources,"trainN":trainN,"testN":N-trainN,"agentIds":AGENTS,"rawDataRedistributed":False,"actualLabelAvailabilityKnown":False,"nativeAgentObservations":False}
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("cache",type=Path);p.add_argument("output",type=Path);p.add_argument("provenance",type=Path);p.add_argument("--download",action="store_true");a=p.parse_args()
    if a.output.exists() or a.provenance.exists():raise FileExistsError("Output already exists")
    a.cache.mkdir(parents=True,exist_ok=True)
    head,rows,meta=prepare(a.cache,a.download)
    with a.output.open("x",encoding="utf-8",newline="\n") as out:
        for v in [head,*rows]:out.write(json.dumps(v,ensure_ascii=False,allow_nan=False)+"\n")
    meta["derivedSha256"]=sha(a.output.read_bytes())
    with a.provenance.open("x",encoding="utf-8") as out:json.dump(meta,out,ensure_ascii=False,indent=2)
    print("E2.34_IOT23 "+json.dumps(meta))
if __name__=="__main__":main()
