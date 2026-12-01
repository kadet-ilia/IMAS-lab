"""Descriptive cross-configuration pilot summaries; no iid pooling claims."""
import json,sys,statistics
rows=[json.loads(line) for line in open(sys.argv[1],encoding="utf-8")]
out=[]
for stress in ["all","step","gradual","variance","recurrent"]:
    cases=[r for r in rows if stress=="all" or r["c"]["detectorStress"]==stress]
    for k,name in enumerate(["CUSUM","Page-Hinkley","ADWIN","BOCPD","MMD"],1):
        a=[r["records"][0]["summary"][k] for r in cases]
        b=[r["records"][1]["summary"][k] for r in cases]
        baseline=[r["records"][1]["summary"][0] for r in cases]
        delays=[v["alarmDelay"] for v in b if v["alarmDelay"] is not None]
        out.append(dict(stress=stress,method=name,N=len(cases),nullAlarms=sum(v["preAlarm"] for v in a),detected=sum(v["detected"] for v in b),early=sum(v["preAlarm"] for v in b),meanDelay=statistics.mean(delays) if delays else None,admitted=sum(v["recoveryAccepted"] for v in b),meanLoss=statistics.mean(v["loss"] for v in b),meanDeltaLoss=statistics.mean(v["loss"]-w["loss"] for v,w in zip(b,baseline)),meanCoverage=statistics.mean(v["coverage"] for v in b)))
with open(sys.argv[2],"w",encoding="utf-8") as f:json.dump(out,f,ensure_ascii=False,indent=2)
print("E2.25_PILOT_SUMMARY "+json.dumps(out,ensure_ascii=False,separators=(",",":")))
