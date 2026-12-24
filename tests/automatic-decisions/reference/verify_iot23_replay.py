"""Verify the repeated public benchmark against the frozen E2.34 record."""
import json,sys,math
from pathlib import Path
def run(old,prov,new):
    old=json.loads(Path(old).read_text(encoding="utf-8"))
    p=json.loads(Path(prov).read_text(encoding="utf-8"))
    n=json.loads(Path(new).read_text(encoding="utf-8"))
    expected=old["provenance"]
    for k in ("datasetId","sources","trainN","testN","agentIds","derivedSha256"):
        assert expected[k]==p[k],k
    assert not p["nativeAgentObservations"] and not p["actualLabelAvailabilityKnown"]
    prev=old["audit"]
    checks=0
    for k in ("trainN","testN","trainClassCounts","testClassCounts","configurations"):
        assert n[k]==prev[k],k
    for a,b in zip(prev["primary"],n["primary"]):
        assert a.keys()==b.keys()
        for k,v in a.items():
            w=b[k]
            if isinstance(v,bool) or v is None or isinstance(v,str):assert v==w
            else:assert math.isclose(v,w,rel_tol=0,abs_tol=2e-8),(k,v,w)
            checks+=1
    return dict(rawCaptures=len(p["sources"]),records=p["trainN"]+p["testN"],configurations=n["configurations"],primaryChecks=checks,independentChecks=n["checks"],derivedSha256=p["derivedSha256"],nativeAgentObservations=False,scientificAcceptance=False,scope="Replay of the existing frozen public benchmark; not new independent field measurements")
if __name__=="__main__":print(json.dumps(run(*sys.argv[1:]),indent=2))
