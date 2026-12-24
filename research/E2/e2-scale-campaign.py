"""Frozen E2.33 performance campaign: identical plans per engine/worker count.
Run once on an otherwise idle machine. Results are hardware-specific.
"""
import json
import math
from pathlib import Path
import sys
from e2_local_api import LocalStudy

def config(n,B,kind,i):
    return dict(groups=[n]*B,u=[[.15]*B,[.85]*B],rho=[.35]*B,m=1000,reps=1,seed=20261220+i,
                family="l1",batchTarget=kind,batchDesign="grid",batchN=32,
                batchAxes=[dict(factor="prior",lo=.1,hi=.4,levels=4 if kind=="exact" else 2),
                           dict(factor="drop",lo=.05,hi=.5,levels=4 if kind=="exact" else 2),
                           *([dict(factor="rhoScale",lo=.1,hi=.9,levels=2)] if kind=="exact" else [])],
                mcN=1000,mcBatch=1000,mcExact=False,mcImportance=False)

def compare(a,b):
    maxdiff=0.;checks=0
    for v,w in zip(a.records(),b.records(),strict=True):
        r,q=v["record"],w["record"]
        assert r["unit"]==q["unit"] and r["primary"]==q["primary"]
        assert len(r["summary"])==len(q["summary"])
        for x,y in zip(r["summary"],q["summary"]):
            assert set(x)==set(y)
            for k,value in x.items():
                if isinstance(value,(int,float)) and not isinstance(value,bool):
                    e=abs(value-y[k]);maxdiff=max(maxdiff,e);assert e<=2e-9,(k,value,y[k])
                else:assert value==y[k],(k,value,y[k])
                checks+=1
    return checks,maxdiff

def main():
    root=Path(sys.argv[1] if len(sys.argv)>1 else "e2-scale-results");root.mkdir()
    out=[];maxdiff=0.;checks=0
    for kind,scales,modes in [
      ("exact",[(2,3),(4,3),(6,3),(8,3)],[("node",1),("node",4),("numpy",1),("numpy",4)]),
      ("mc",[(5,2),(10,5),(25,10),(50,20)],[("node",1),("node",4)])]:
        for i,(n,B) in enumerate(scales):
            folder=root/f"{kind}-{B}x{n}";folder.mkdir();c=config(n,B,kind,i);conf=folder/"config.json";conf.write_text(json.dumps(c))
            base=None
            for engine,workers in modes:
                study=LocalStudy(folder/f"{engine}-{workers}")
                r=study.run(conf,workers=workers,engine=engine,monitor=True)
                assert r["complete"]
                entry=dict(kind=kind,groups=B,size=n,agents=n*B,space=str(math.prod([(n+1)*(n+2)//2]*B)),engine=engine,workers=workers,units=r["total"],wallMs=r["wallMs"],workerCpuMs=r["workerCpuMs"],pythonCpuMs=r["pythonCpuMs"],treePeak=r["sampledTreePeakRssBytes"],workerPeak=r["maxWorkerPeakRssBytes"],pythonPeak=r["maxPythonPeakRssBytes"],payloadBytes=r["payloadBytes"],engines=r["engineCounts"])
                if base is None:base=study
                else:
                    a,b=compare(base,study);checks+=a;maxdiff=max(maxdiff,b)
                out.append(entry)
                print("E2.33_SCALE "+json.dumps(entry),flush=True)
    (root/"summary.json").write_text(json.dumps(out,indent=2))
    print("E2.33_SCALE_AUDIT "+json.dumps(dict(configurations=144,runs=len(out),units=sum(v["units"] for v in out),parityChecks=checks,maxAbsDiff=maxdiff)),flush=True)
if __name__=="__main__":main()
