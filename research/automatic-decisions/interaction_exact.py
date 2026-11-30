"""Exact rational oracle risk and witness checker for E2.20.
Usage: python research/automatic-decisions/interaction_exact.py export.json
The decimals in the exported JSON are interpreted as exact rational inputs.
No calibration policy or continuous sign enclosure is certified by this tool.
"""
import argparse
import itertools
import json
import sys
from decimal import Decimal
from fractions import Fraction as F
from math import comb, prod

def qcount(n,u,rho,family):
    base=[comb(n,j)*u**j*(1-u)**(n-j) for j in range(n+1)]
    if not rho or n==1 or u in (0,1):
        return base
    if rho<0:
        if family!="shock":
            raise ValueError("negative beta correlation")
        mu=n*u
        a=mu.numerator//mu.denominator
        t=mu-a
        rmin=(t*(1-t)/(n*u*(1-u))-1)/(n-1)
        if rho<rmin:
            raise ValueError("infeasible correlation")
        w=rho/rmin
        q=[(1-w)*v for v in base]
        q[a]+=w*(1-t)
        q[a+1]+=w*t
        return q
    if family=="shock" or rho==1:
        return [(1-rho)*v+rho*((1-u)*(j==0)+u*(j==n)) for j,v in enumerate(base)]
    if family!="beta":
        raise ValueError("unknown count law")
    a=u*(1-rho)/rho
    b=(1-u)*(1-rho)/rho
    rising=lambda z,k:prod(z+i for i in range(k))
    return [comb(n,j)*rising(a,j)*rising(b,n-j)/rising(a+b,n) for j in range(n+1)]

def cc(n,k):
    return comb(n,k) if 0<=k<=n else 0

def conditional(c,rho):
    rho=F(rho)
    ns=c["groups"]
    N=sum(ns)
    family=c["interactionLaw"]
    eta=F(c.get("interactionCross",0))
    prior=F(c["prior"])
    b,f,d,e=(F(c[k]) for k in ("b","f","d","c"))
    if not 0<=eta<=1 or not -1<=rho<=1:
        raise ValueError("invalid dependence")
    latent=prod(n+1 for n in ns)
    observed=prod((n+1)*(n+2)//2 for n in ns)
    if not ns or len(ns)>5 or N>30 or latent*observed>300000:
        raise ValueError("exact reference budget exceeded")
    q=[[qcount(n,F(u),rho,family) for n,u in zip(ns,row)] for row in c["u"]]
    joint=[]
    for row in q:
        if any(sum(a)!=1 or min(a)<0 for a in row):
            raise ValueError("invalid marginal")
        cumulative=[list(itertools.accumulate(a,initial=F(0))) for a in row]
        states=[]
        for js in itertools.product(*(range(n+1) for n in ns)):
            independent=prod(a[j] for a,j in zip(row,js))
            coupled=max(F(0),min(a[j+1] for a,j in zip(cumulative,js))-max(a[j] for a,j in zip(cumulative,js)))
            w=(1-eta)*independent+eta*coupled
            if w: states.append((js,w))
        assert sum(w for _,w in states)==1
        joint.append(states)
    risk=[F(0)]*(N+1)
    mass=[F(0)]*(N+1)
    pairs=[[(m,k) for m in range(n+1) for k in range(m+1)] for n in ns]
    for obs in itertools.product(*pairs):
        miss=N-sum(m for m,k in obs)
        # Work directly with combinatorial counts, not Bernstein transformations.
        weight=F(prod(comb(n,m) for n,(m,k) in zip(ns,obs)),comb(N,miss))
        h=[[F(cc(j,k)*cc(n-j,m-k),comb(n,m)) for j in range(n+1)] for n,(m,k) in zip(ns,obs)]
        probs=[weight*sum(w*prod(a[j] for a,j in zip(h,js)) for js,w in states) for states in joint]
        p0=(1-prior)*probs[0]
        p1=prior*probs[1]
        mass[miss]+=p0+p1
        risk[miss]+=min(b*p1,f*p0+d*p1,e*(p0+p1))
    assert all(v==1 for v in mass)
    return risk

def evaluate(a,delta):
    delta=F(delta)
    n=len(a)-1
    return sum(v*comb(n,k)*delta**k*(1-delta)**(n-k) for k,v in enumerate(a))

def contrast(c,lo,hi,dl,dh):
    a=conditional(c,lo)
    b=conditional(c,hi)
    return evaluate(b,dh)-evaluate(b,dl)-evaluate(a,dh)+evaluate(a,dl)

def witnesses(payload):
    output=[]
    for rec in payload["records"]:
        c=rec["modelConfig"]
        for row in rec["summary"]:
            if not row["policy"].startswith("Байес") or not (row.get("witnessContrast") or 0)>0:
                continue
            if len(output)>=64:
                raise ValueError("more than 64 witnesses; split the export")
            lo=row.get("witnessRhoLo") if row.get("witnessRhoLo") is not None else row["rhoLo"]
            hi=row.get("witnessRhoHi") if row.get("witnessRhoHi") is not None else row["rhoHi"]
            try:
                v=contrast(c,lo,hi,row["witnessFrom"],row["witnessTo"])
                output.append({"case":row["case"],"rep":row["rep"],"rhoLo":str(lo),"rhoHi":str(hi),"dropLo":str(row["witnessFrom"]),"dropHi":str(row["witnessTo"]),"exact":str(v),"value":float(v),"positive":v>0})
            except ValueError as exc:
                output.append({"case":row["case"],"rep":row["rep"],"status":"not_verified","reason":str(exc)})
    return output

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export",nargs="?")
    parser.add_argument("--points",action="store_true",help="read JSON list of config/rho objects from stdin")
    args=parser.parse_args()
    if args.points:
        data=json.load(sys.stdin,parse_float=Decimal)
        out=[]
        for item in data:
            a=conditional(item["config"],item["rho"])
            out.append({"coefficients":[float(v) for v in a],"exact":[str(v) for v in a]})
    else:
        if not args.export: parser.error("export required")
        with open(args.export,encoding="utf-8") as file:
            out=witnesses(json.load(file,parse_float=Decimal))
    print(json.dumps(out,ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
