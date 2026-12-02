"""Independent exact evaluation from exported actions; no JS or RNG.
Uses binomial thinning of the common-shock mixture, not hypergeometric sums.
M6 actions are held fixed, not independently reconstructed.
"""
from fractions import Fraction as F
from math import comb
from itertools import product
import json
import sys

def decode(v):
    return F(int(v["numerator"]),int(v["denominator"]))
def binom(n,k,p):
    return comb(n,k)*p**k*(1-p)**(n-k)
def evaluate(a,t):
    n=len(a)-1
    return sum(v*binom(n,k,t) for k,v in enumerate(a))
def restrict(a,l,h):
    # Bernstein coefficients of restricted polynomial via blossom identity.
    n=len(a)-1
    return [sum(a[i+j]*binom(n-k,i,l)*binom(k,j,h)
                for i in range(n-k+1) for j in range(k+1))
            for k in range(n+1)]
def sign(v):
    return "positive" if v>0 else "negative" if v<0 else "zero"
def verify(data):
    checks=0
    def equal(a,b):
        nonlocal checks
        assert a==b,(a,b)
        checks+=1
    for r in data:
        c=r["appliedModel"];ns=c["groups"];N=sum(ns)
        rs=[F(str(c[k])) for k in ("rhoFrom","rhoTo")]
        ds=[F(str(c[k])) for k in ("dropFrom","dropTo")]
        u=[[F(str(v)) for v in a] for a in c["u"]]
        pi=F(str(c["prior"]));b,f,d,z=[F(str(c[k])) for k in ("b","f","d","c")]
        costs=[[0,f,z],[b,d,z]]
        pairs=[[(m,k) for m in range(n+1) for k in range(m+1)] for n in ns]
        pols=[r["actions"]["oracle"],r["actions"]["m6"]]
        C={(a,l,j,t):[F(0)]*(N+1) for a,l,j,t in product(range(2),repeat=4)}
        mass=[[F(0)]*(N+1) for _ in range(2)]
        switch_variation=[F(0),F(0)]
        local_bounds=[[F(0),F(0)] for _ in range(2)]
        conditional_bounds=[[F(0),F(0)] for _ in range(2)]
        for idx,o in enumerate(product(*pairs)):
            missing=N-sum(m for m,k in o)
            w=F(1,comb(N,missing))
            for n,(m,k) in zip(ns,o):w*=comb(n,m)
            for l,rho in enumerate(rs):
                p=[]
                for x in range(2):
                    v=pi if x else 1-pi
                    for g,(m,k) in enumerate(o):
                        p0=u[x][g]
                        v*=((1-rho)*binom(m,k,p0)+rho*((1-p0)*(k==0)+p0*(k==m)))
                    p.append(v)
                risks=[sum(p[x]*costs[x][a] for x in range(2)) for a in range(3)]
                equal(pols[0][l][idx],min(range(3),key=lambda a:risks[a]))
                mass[l][missing]+=w*sum(p)
                # Actual mask probability difference; w allocates conditional missing count.
                wd=w*abs(binom(N,missing,ds[1])-binom(N,missing,ds[0]))
                for j in range(2):
                    a,b=pols[j][0][idx],pols[j][1][idx]
                    if a!=b:
                        switch_variation[j]+=wd*sum(p)/2
                        local_bounds[j][0]+=wd*sum(p[x]*abs(costs[x][a]-costs[x][b]) for x in range(2))/2
                        conditional_bounds[j][0]+=wd*abs(risks[a]-risks[b])/2
                        if (a!=2)!=(b!=2):
                            local_bounds[j][1]+=wd*sum(p)/2
                            conditional_bounds[j][1]+=wd*sum(p)/2
                for a,j in product(range(2),repeat=2):
                    action=pols[j][a][idx]
                    C[a,l,j,0][missing]+=w*risks[action]
                    C[a,l,j,1][missing]+=w*sum(p)*(action!=2)
        for a in mass:
            for v in a:equal(v,F(1))
        names=["Байес","M6"];metrics=["loss","coverage"]
        for v in r["trace"]:
            a=rs.index(F(str(v["policyRho"])));l=rs.index(F(str(v["rho"])))
            j=names.index(v["policy"]);t=metrics.index(v["metric"])
            equal(evaluate(C[a,l,j,t],F(str(v["drop"]))),decode(v["exact"]))
        for j,t in product(range(2),repeat=2):
            A,B,D,E=[C[a,l,j,t] for a,l in product(range(2),repeat=2)]
            total=[e-a for a,e in zip(A,E)]
            structural=[(b-a+e-d)/2 for a,b,d,e in zip(A,B,D,E)]
            switching=[a-b for a,b in zip(total,structural)]
            v=next(v for v in r["exact"] if v["policy"]==names[j] and v["metric"]==metrics[t])
            bound=switch_variation[j]*(max(max(row) for row in costs) if t==0 else 1)
            equal(bound,decode(v["switchBoundExact"]))
            equal(abs(decode(v["structuralExact"]))>bound,v["signStable"])
            assert abs(decode(v["switchExact"]))<=conditional_bounds[j][t]<=local_bounds[j][t]<=bound
            equal(local_bounds[j][t],decode(v["localBoundExact"]))
            equal(conditional_bounds[j][t],decode(v["conditionalBoundExact"]))
            equal(abs(decode(v["structuralExact"]))>local_bounds[j][t],v["signStableLocal"])
            equal(abs(decode(v["structuralExact"]))>conditional_bounds[j][t],v["signStableConditional"])
            for k,a in [("total",total),("structuralExact",structural),("switchExact",switching)]:
                q=evaluate(a,ds[1])-evaluate(a,ds[0]);equal(q,decode(v[k]));equal(sign(q),v[k]["sign"])
            for component,a in [("total",total),("structural",structural),("switching",switching),("fixed0",[b-a for a,b in zip(A,B)]),("fixed1",[e-d for d,e in zip(D,E)])]:
                der=[N*(y-x) for x,y in zip(a,a[1:])]
                cc=next(v for v in r["coefficients"] if v["policy"]==names[j] and v["metric"]==metrics[t] and v["component"]==component)
                equal(der,list(map(decode,cc["control"])))
                rr=[v for v in r["regions"] if v["policy"]==names[j] and v["metric"]==metrics[t] and v["component"]==component]
                last=ds[0]
                for v in rr:
                    lo,hi=decode(v["from"]),decode(v["to"]);equal(lo,last);assert hi>lo
                    b=restrict(der,lo,hi);equal(min(b),decode(v["lower"]));equal(max(b),decode(v["upper"]))
                    l,h=min(b),max(b)
                    s="positive" if l>0 else "negative" if h<0 else "zero" if l==h==0 else "nonnegative" if l>=0 else "nonpositive" if h<=0 else "unresolved"
                    equal(s,v["sign"]);last=hi
                equal(last,ds[1])
    return {"cases":len(data),"exact_checks":checks,"scope":"exact policy evaluation, Bayes actions, Bernstein coefficients, subdivision and sign; M6 calibration not independently reconstructed"}
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
