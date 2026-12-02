"""Independent primary L1 finite-cohort policy/score audit.
Reads the derived file, not live data; does not authenticate source labels.
"""
import argparse,collections,hashlib,json,math
from pathlib import Path
from fractions import Fraction
def near(a,b):
    if a is None or b is None:
        assert a is b,(a,b);return
    assert abs(a-b)<2e-8,(a,b)
def mean(v):return math.fsum(v)/len(v)
def comb(n,k):return math.comb(n,k) if 0<=k<=n else 0
def hyper(n,m,k,j):
    return float(Fraction(comb(j,k)*comb(n-j,m-k),comb(n,m)))
def upper(h,p,radius):
    # Optimize linear expectation over TV ball by moving mass to a maximizer.
    high=max(h);remaining=radius/2;value=math.fsum(a*b for a,b in zip(h,p))
    for j in sorted(range(len(h)),key=lambda i:h[i]):
        if remaining<=0 or h[j]==high:break
        v=min(remaining,p[j]);remaining-=v;value+=v*(high-h[j])
    return min(1.,max(0.,value))
def audit(data,report,provenance):
    raw=data.read_bytes();head,*rows=map(json.loads,raw.decode().splitlines());r=json.loads(report.read_text(encoding="utf-8"));p=json.loads(provenance.read_text(encoding="utf-8"))
    digest=hashlib.sha256(raw).hexdigest()
    assert digest==r["rawSha256"]==p["derivedSha256"]
    assert r["kind"]==head["provenance"]["kind"]=="semi_synthetic" and not r["scientificAcceptance"]
    assert r["protocol"]["manifest"]["datasetId"]==p["datasetId"]
    assert len(r["rows"])==128
    train=[v for v in rows if v["split"]=="train"];test=[v for v in rows if v["split"]=="test"];N=len(test)
    assert len(train)==p["trainN"] and N==p["testN"] and all(v["x"] in (0,1) for v in rows)
    c=r["primary"]["config"];assert c["family"]=="l1";groups=head["groups"];B=len(groups);M=[sum(v["x"]==x for v in train) for x in (0,1)]
    counts=[[[sum(v["x"]==x and sum(v["agents"][g])==j for v in train) for j in range(n+1)] for g,n in enumerate(groups)] for x in (0,1)]
    assert counts==r["primary"]["counts"];prior=M[1]/len(train);near(prior,c["prior"])
    low,high,nom=[[],[]],[[],[]],[[],[]]
    for x in (0,1):
        for g,n in enumerate(groups):
            h=[ [hyper(n,m,k,j) for j in range(n+1)] for m in range(n+1) for k in range(m+1)]
            q=[v/M[x] for v in counts[x][g]];radius=min(2,math.sqrt(2/M[x]*math.log((2**(n+1)-2)*2*B/c["alpha"])))
            low[x].append([1-upper([1-v for v in a],q,radius) for a in h]);high[x].append([upper(a,q,radius) for a in h]);nom[x].append([math.fsum(a*b for a,b in zip(v,q)) for v in h])
    def interval(l,h,ix):
        def prod(x,a):return math.prod(a[x][g][j] for g,j in enumerate(ix))*(prior if x else 1-prior)
        a,b,d,e=prod(0,l),prod(0,h),prod(1,l),prod(1,h)
        if b==e==0:return 0,1
        if b==0:return 1,1
        if e==0:return 0,0
        return d/(d+b),e/(e+a)
    def action(lo,hi,method):
        theta=c["f"]/(c["b"]+c["f"]-c["d"]);w0=c["b"]*hi;w1=c["f"]+(c["d"]-c["f"])*lo
        if method==7:return (int(w1<w0) if min(w0,w1)<=c["c"] else 2)
        return 0 if hi<theta and w0<=c["c"] else 1 if lo>theta and w1<=c["c"] else 2
    def loss(a,x):return c["c"] if a==2 else c["b"]*x if a==0 else c["d"] if x else c["f"]
    policies=r["primary"]["summary"];trace=r["primary"]["trace"];assert len(trace)==4*N
    checks=0;computed=[]
    for k in range(4):
        t=trace[k*N:(k+1)*N];actions=[];probs=[]
        for v,w in zip(test,t):
            assert v["id"]==w["id"] and v["x"]==w["x"]
            ix=[len(a)*(len(a)+1)//2+sum(a) for a in v["agents"]]
            I=interval(nom,nom,ix) if k==2 else interval(low,high,ix)
            a=2 if k==3 else action(*I,7 if k==1 else 6)
            assert a==w["action"],(k,v["id"],I,a,w["action"])
            if k!=3:
                near(I[0],w["lo"]);near(I[1],w["hi"]);probs.append(sum(I)/2);checks+=2
            near(loss(a,v["x"]),w["loss"]);actions.append(a);checks+=2
        computed.append(actions);s=policies[k];truth=[v["x"] for v in test]
        vals=[loss(a,x) for a,x in zip(actions,truth)]
        near(s["lossLow"],mean(vals));near(s["lossHigh"],mean(vals));near(s["coverage"],mean([a!=2 for a in actions]))
        near(s["missLow"],mean([a==0 and x==1 for a,x in zip(actions,truth)]));near(s["falseLow"],mean([a==1 and x==0 for a,x in zip(actions,truth)]))
        if k<3:
            score=r["primary"]["externalDiagnostics"]["forecasts"][k]
            near(score["brier"]["low"],mean([(p-x)**2 for p,x in zip(probs,truth)]))
        checks+=5
    for i,contrast in enumerate(r["primary"]["contrasts"],1):
        g=mean([loss(b,v["x"])-loss(a,v["x"]) for a,b,v in zip(computed[0],computed[i],test)])
        near(g,contrast["gainLow"]);near(g,contrast["gainHigh"])
    for v in r["rows"]:
        assert len(v["summary"])==4
        for s in v["summary"]:
            near(s["lossLow"],s["lossHigh"]);assert 0<=s["coverage"]<=1 and not s["certified"]
    d=r["primary"]["externalDiagnostics"]
    result=dict(trainN=len(train),testN=N,trainClassCounts=M,testClassCounts=[sum(v["x"]==x for v in test) for x in (0,1)],checks=checks,configurations=len(r["rows"]),primary=policies,conditional=d["conditional"],prior=d["prior"],incidents=d["incidents"],forecasts=[{k:v for k,v in x.items() if k!="reliability"} for x in d["forecasts"]],gain=r["primary"]["contrasts"],sourceHashes=[{"capture":x["capture"],"sha256":x["sha256"],"rows":x["rows"],"labels":x["labels"]} for x in p["sources"]])
    print("E2.34_BENCHMARK_AUDIT "+json.dumps(result,ensure_ascii=False))
    return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("data",type=Path);p.add_argument("report",type=Path);p.add_argument("provenance",type=Path);p.add_argument("summary",type=Path)
    a=p.parse_args();v=audit(a.data,a.report,a.provenance);a.summary.write_text(json.dumps(v,ensure_ascii=False,indent=2),encoding="utf-8")
