"""E2.50 independent audit of exported primary counts and arithmetic.
This is not a second implementation of every optimizer. Mathematical reference
coverage of individual kernels is recorded separately in the stage protocols.
"""
from __future__ import annotations
import hashlib,json,math,sys
from fractions import Fraction
from pathlib import Path
from collections import Counter
BLOCKS=("core","safe","joint","interaction","admission","structure","voi","long","queue","rare")
ROOT=20261283
MR_METRICS=("fn","fp","loss","abstain")
TOL=1e-7
def close(a,b):
    if a is None or b is None: assert a is b,(a,b);return
    assert isinstance(a,(int,float)) and isinstance(b,(int,float)) and math.isfinite(a) and math.isfinite(b) and abs(a-b)<=TOL*max(1,abs(b)),(a,b)
def hist(H,c,N,s,conditional=False):
    assert len(H)==2 and all(len(a)==3 for a in H) and all(isinstance(v,int) and v>=0 for a in H for v in a)
    assert sum(map(sum,H))==N
    cov=1-(H[0][2]+H[1][2])/N
    L=(c["b"]*H[1][0]+c["f"]*H[0][1]+c["d"]*H[1][1]+c["c"]*(H[0][2]+H[1][2]))/N
    close(s["coverage"],cov)
    if conditional:
        close(s["fn"],H[1][0]/sum(H[1]) if sum(H[1]) else None)
        close(s["fp"],H[0][1]/sum(H[0]) if sum(H[0]) else None)
    else:
        close(s["miss"],H[1][0]/N);close(s["false"],H[0][1]/N)
    return L
def rational(v):return Fraction(int(v["numerator"]),int(v["denominator"]))
def finite(v):
    if isinstance(v,float):assert math.isfinite(v)
    elif isinstance(v,dict):
        for x in v.values():finite(x)
    elif isinstance(v,list):
        for x in v:finite(x)
def audit_row(row):
    c=row["config"];r=row["result"];b=row["block"];s=r["summary"]
    finite(row);assert s
    for v in s:
        # Raw importance-weighted coverage = 1 - estimated abstention can be
        # negative; population coverage and its confidence interval cannot.
        if b!="rare" and v.get("coverage") is not None:assert -TOL<=v["coverage"]<=1+TOL
        if v.get("loss") is not None:assert v["loss"]>=-TOL
    metrics={}
    if b=="core":
        for a in r["counts"]:
            assert len(a)==len(c["groups"])
            assert all(len(v)==n+1 and sum(v)==c["m"] for v,n in zip(a,c["groups"]))
        close(hist(r["hist"],c,r["N"],r["observed"]),r["observed"]["loss"])
        assert r["testSeed"]!=c["seed"];e=r["exact"];cert=r["certificate"]
        assert cert["lower"]<=cert["tight"]+TOL
        metrics={"coverage_error":abs(e["coverage"]-r["observed"]["coverage"]),"loss_error":abs(e["loss"]-r["observed"]["loss"]),"coverage_interval_miss":int(not r["interval"][0]-TOL<=e["coverage"]<=r["interval"][1]+TOL),"loss_interval_miss":int(not r["interval"][2]-TOL<=e["loss"]<=r["interval"][3]+TOL),"certificate_observed_shortfall":int(e["coverage"]+TOL<cert["tight"]),"point_risk_violation":cert["violation"]}
    elif b=="safe":
        R=r["requirements"];eligible=[]
        for v in r["candidates"]:
            assert all(sum(a)==c["safeValidationN"] for a in v["validationCounts"])
            f=v["fnUpper"]<=R["fn"] and v["fpUpper"]<=R["fp"] and v["coverageLower"]>=R["coverage"]
            assert f==v["feasible"]
            if f:eligible.append(v)
        rank=sorted(eligible,key=lambda v:(v["lossUpper"],-v["coverageLower"],v["id"]))
        assert r["selected"]==(rank[0]["id"] if rank else None)
        m=s[-1];assert (m["candidate"] is not None)==bool(rank)
        if rank:
            assert m["technicalViolation"]<=TOL
        metrics={"selected":int(bool(rank)),"observed_exceedance":int(bool(rank) and (m["fn"]>R["fn"]+TOL or m["fp"]>R["fp"]+TOL or m["coverage"]<R["coverage"]-TOL))}
    elif b=="joint":
        assert all(sum(a)==c["safeValidationN"] for a in r["validation"])
        a=r["audit"];assert 0<=a["k"]<=a["n"]==c["jcAudit"]
        close(r["alpha"],c["alpha"])
        for v in r["choices"]:
            z=v["bounds"]
            if v["feasible"]:
                assert z["fnUpper"]<=c["safeFN"] and z["fpUpper"]<=c["safeFP"] and z["coverageLower"]>=c["safeCoverage"] and z["endFNUpper"]<=c["jcEndFN"] and z["endFPUpper"]<=c["jcEndFP"] and z["failureUpper"]<=c["jcFail"] and z["totalUpper"]<=c["jcRisk"]
        eligible=[v for v in r["choices"] if v["feasible"]]
        rank=sorted(eligible,key=lambda v:(v["bounds"]["totalUpper"],-v["bounds"]["coverageLower"],v["id"]))
        assert r["selected"]==(rank[0]["id"] if rank else None)
        if r["scope"] and r["covered"] and rank:assert r["violation"]<=TOL
        metrics={"in_scope":int(r["scope"]),"covered":int(r["covered"]),"selected":int(bool(rank)),"selected_in_scope":int(bool(rank) and r["scope"]),"violation":int(r["violation"] is not None and r["violation"]>TOL)}
    elif b=="interaction":
        for a in r["areas"]:assert sum(map(rational,a.values()))==1
        for k,key in enumerate(("bayes","fixed")):
            A=[[rational(v) for v in z] for z in r["corners"][key]]
            for j in range(2):
                v=A[3][j]-A[2][j]-A[1][j]+A[0][j]
                m=s[2*k+j];close(float(v),m["contrast"])
                assert m["sign"]==("positive" if v>0 else "negative" if v<0 else "zero")
                close(sum(m[x] for x in ("positive","negative","zero","unresolved")),1)
        metrics={"bayes_unresolved":s[0]["unresolved"],"bayes_positive_loss":int(s[0]["sign"]=="positive"),"bayes_negative_loss":int(s[0]["sign"]=="negative"),"fixed_positive_loss":int(s[2]["sign"]=="positive")}
    elif b=="admission":
        assert r["steps"]==c["steps"] and len(r["H"])==3
        for H,m in zip(r["H"],s):close(hist(H,c,c["steps"],m,True),m["loss"])
        close(s[2]["partialCertified"],r["partial"]/r["steps"])
        assert len(r["attempts"])<=c["admissionAttempts"]
        assert all(0<=a["at"]<=c["steps"] for a in r["attempts"])
        metrics={"partial":r["partial"],"revoked":r["revoked"],"loss_gain":s[0]["loss"]-s[2]["loss"],"admissions":s[2]["admissions"]}
    elif b=="structure":
        assert r["steps"]==c["steps"] and len(r["H"])==5
        for H,m in zip(r["H"],s):
            close(hist(H,c,c["steps"],m),m["decisionLoss"])
            close(m["loss"],m["decisionLoss"]+sum(m[k] for k in ("reconfCost","searchCost","operatingCost","auditCost"))/c["steps"])
        for v in r["commits"]:
            if v["comparison"]:assert v["comparison"]["accepted"] and v["comparison"]["lowerNPV"]>c["structEconomyMinNPV"]
        metrics={"economic_changes":s[4]["changes"],"loss_gain":s[1]["loss"]-s[4]["loss"],"applicable_requests":s[4]["applicableRequests"],"violation_requests":s[4]["violationRequests"]}
    elif b=="voi":
        A=next(v for v in s if v["policy"]=="active_robust");B=next(v for v in s if v["policy"]=="cyclic_robust");sel=next(v for v in s if v["selected"])
        assert A["rectangularUpper"]<=B["rectangularUpper"]+TOL
        assert all(not v["eligible"] or sel["fixedUpper"]<=v["fixedUpper"]+TOL for v in s)
        for v in s:
            if r["nominalAudit"]["eventContained"]:assert v["violation"]<=TOL and v["loss"]<=v["rectangularUpper"]+TOL
            if r["nominalAudit"]["tvContained"]:assert v["loss"]<=v["fixedUpper"]+TOL
        metrics={"rectangular_gain":B["rectangularUpper"]-A["rectangularUpper"],"selected_loss":sel["loss"],"nominal_contained":int(r["nominalAudit"]["tvContained"])}
    elif b=="long":
        assert r["lower"]<=r["upper"]+TOL;close(r["gap"],r["upper"]-r["lower"])
        for v in s:
            assert v["maxTime"]<=c["pomdpHorizon"] and v["maxQueries"]<=c["pomdpResourceQueries"] and v["maxUnits"]<=c["pomdpResourceBudget"]
            assert v["unsafe"]<=TOL and v["stressUnsafe"]<=TOL
        assert all(v["nodes"]<=c["longNodes"] for v in r["searches"])
        metrics={"gap":r["gap"],"within_tolerance":int(r["gap"]<=c["pomdpTolerance"]+TOL)}
    elif b=="queue":
        assert r["lower"]<=r["upper"]+TOL;close(r["gap"],max(0,r["upper"]-r["lower"]))
        assert sum(v["unconstrained"] for v in s)==1 and sum(v["selected"] for v in s)==int(r["selected"] is not None)
        close(min(v["upperRisk"] for v in s),r["upper"])
        f=[v for v in s if v["feasible"]]
        if f:
            a=next(v for v in s if v["selected"]);assert a["feasible"];close(a["upperRisk"],min(v["upperRisk"] for v in f))
        else:assert r["selected"] is None
        metrics={"gap":r["gap"],"feasible":int(bool(f)),"proven_infeasible":int(r["status"]=="proven_infeasible")}
    elif b=="rare":
        assert len(s)==6 and len(r["trace"])==24
        assert all(v["N"]+v["pilotN"]==c["mcN"] and v["totalGroupDraws"]==c["mcN"]*len(c["groups"]) for v in s)
        L=max(c[k] for k in ("b","f","d","c"));seen=set()
        by_kind={v["kind"]:v for v in s}
        assert set(by_kind)==set(range(6))
        assert len(r["truth"])==4
        outside=0
        for v in r["trace"]:
            k,metric=v["kind"],v["metric"];key=(k,metric)
            assert k in by_kind and metric in MR_METRICS and key not in seen
            seen.add(key);m=by_kind[k];j=MR_METRICS.index(metric)
            scale=L if metric=="loss" else 1
            q=m["plan"].get("r")
            expected_bound=([1/c["prior"],1/(1-c["prior"]),1,1][j] if k==0 else [2/q,2/q,2*max(c["prior"],1-c["prior"])/q,2*max(c["prior"],1-c["prior"])/q][j])*scale
            close(v["bound"],expected_bound)
            assert -TOL<=v["estimate"]<=expected_bound+TOL
            assert -TOL<=v["exact"]<=scale+TOL
            assert -TOL<=v["low"]<=v["high"]<=scale+TOL
            assert v["exactMSE"]>=-TOL and v["exactVariance"]>=-TOL
            close(v["exact"],r["truth"][j]*scale)
            close(v["exactMSE"],v["exactVariance"]/m["N"])
            close(v["width"],v["high"]-v["low"])
            close(v["squaredError"],(v["estimate"]-v["exact"])**2)
            close(m[metric],v["estimate"]);close(m[metric+"Low"],v["low"]);close(m[metric+"High"],v["high"])
            assert v["covered"]==(v["low"]-1e-10*scale<=v["exact"]<=v["high"]+1e-10*scale)
            if metric=="abstain":
                close(m["coverage"],1-v["estimate"])
                close(m["coverageLow"],1-v["high"])
                close(m["coverageHigh"],1-v["low"])
                close(m["exactCoverage"],1-v["exact"])
                assert -TOL<=m["coverageLow"]<=m["coverageHigh"]<=1+TOL
                assert -TOL<=m["exactCoverage"]<=1+TOL
                if k==0:assert -TOL<=m["coverage"]<=1+TOL
                outside+=int(not 0<=m["coverage"]<=1)
        assert len(seen)==24
        metrics={"interval_misses":sum(not v["low"]-TOL<=v["exact"]<=v["high"]+TOL for v in r["trace"]),"mean_squared_error":sum(v["squaredError"] for v in r["trace"])/24,"raw_coverage_outside_unit_interval":outside}
    else:raise AssertionError(b)
    return metrics
def audit(folder):
    folder=Path(folder);m=json.loads((folder/"manifest.json").read_text());raw=(folder/"units.jsonl").read_bytes()
    assert m["schema"]=="imas-e2-final-shard-v1" and m["root"]==ROOT and m["block"] in BLOCKS and hashlib.sha256(raw).hexdigest()==m["sha256"]
    assert 0<=m["first"]<m["last"]<=512 and 1<=m["units"]<=22
    seen=set();seeds=set();bases={};stats=Counter()
    for line in raw.splitlines():
        r=json.loads(line);b,i,j=r["block"],r["i"],r["j"];key=(i,j)
        assert b==m["block"] and m["first"]<=i<m["last"] and 0<=j<m["units"] and key not in seen
        seed=r["config"]["seed"];assert seed not in seeds
        seen.add(key);seeds.add(seed);bases.setdefault(i,r["baseHash"]);assert bases[i]==r["baseHash"]
        try:stats.update(audit_row(r))
        except Exception as exc:raise AssertionError(f"Audit failed: block={b}, configuration={i}, unit={j}, seed={seed}") from exc
    assert len(seen)==m["calculationUnits"]==(m["last"]-m["first"])*m["units"]
    assert len(set(bases.values()))==m["baseConfigurations"]==m["last"]-m["first"]
    return dict(block=m["block"],first=m["first"],last=m["last"],units=m["units"],configurations=len(bases),calculationUnits=len(seen),sha256=m["sha256"],root=m["root"],unitSeeds=sorted(seeds),baseHashes=[bases[i] for i in sorted(bases)],metricSums=dict(stats),scope="Independent arithmetic, accounting and invariants; not complete independent reimplementation of every solver")
if __name__=="__main__":print(json.dumps(audit(sys.argv[1]),ensure_ascii=False,indent=2,allow_nan=False))
