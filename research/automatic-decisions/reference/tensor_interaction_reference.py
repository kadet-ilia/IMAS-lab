"""Independent exact reference, in monomial basis.
Uses latent full counts and binomial thinning, not the ternary category
construction or de Casteljau subdivision of the JavaScript implementation.
"""
from fractions import Fraction as F
from itertools import product
from math import comb
import json
import sys

def decode(v):
    return F(int(v["numerator"]),int(v["denominator"]))
def const(v):
    return {(0,0):F(v)} if v else {}
def add(a,b):
    c=dict(a)
    for k,v in b.items():c[k]=c.get(k,F(0))+v
    return {k:v for k,v in c.items() if v}
def scale(a,v):
    return {k:w*v for k,w in a.items() if w*v}
def mul(a,b):
    c={}
    for (i,j),v in a.items():
        for (k,l),w in b.items():
            z=(i+k,j+l);c[z]=c.get(z,F(0))+v*w
    return {k:v for k,v in c.items() if v}
def prod(a):
    p=const(1)
    for v in a:p=mul(p,v)
    return p
def total(a):
    p={}
    for v in a:p=add(p,v)
    return p
def power(a,n):
    return prod([a]*n)
def val(a,r,d):
    return sum((v*r**i*d**j for (i,j),v in a.items()),F(0))
def deriv(a):
    return {(i-1,j-1):v*i*j for (i,j),v in a.items() if i and j}
def control(a,box,B,N):
    l,h,d,e=box
    coeff={}
    for (i,j),v in a.items():
        for k in range(i+1):
            for m in range(j+1):
                z=(k,m)
                coeff[z]=coeff.get(z,F(0))+v*comb(i,k)*l**(i-k)*(h-l)**k*comb(j,m)*d**(j-m)*(e-d)**m
    out=[]
    for i in range(B+1):
        for j in range(N+1):
            out.append(sum((v*F(comb(i,k),comb(B,k))*F(comb(j,m),comb(N,m))
                for (k,m),v in coeff.items() if k<=i and m<=j),F(0)))
    return out
def binpoly(n,k,drop):
    if k<0 or k>n:return {}
    return scale(mul(power(add(const(1),scale(drop,-1)),k),power(drop,n-k)),comb(n,k))
def group(n,m,k,u,a,b):
    terms=[]
    for mode in range(2):
        terms.append(total(scale(mul(binpoly(j,k,a),binpoly(n-j,m-k,b)),
             comb(n,j)*u**j*(1-u)**(n-j) if mode==0 else (1-u if j==0 else u if j==n else 0))
             for j in range(n+1)))
    return terms
def signature(lo,hi):
    return "positive" if lo>0 else "negative" if hi<0 else "zero" if lo==hi==0 else "nonnegative" if lo>=0 else "nonpositive" if hi<=0 else "unresolved"

def verify(data):
    checks=0
    stable=0
    unresolved=0
    def equal(a,b):
        nonlocal checks
        assert a==b,(a,b)
        checks+=1
    for v in data:
        c=v["appliedModel"];ns=c["groups"];B=len(ns);N=sum(ns)
        pi,cross,a,b=[F(str(c[k])) for k in ("prior","tensorCross","tensorPositive","tensorNegative")]
        u=[[F(str(t)) for t in row] for row in c["u"]]
        costs=[[F(0),F(str(c["f"])),F(str(c["c"]))],[F(str(c["b"])),F(str(c["d"])),F(str(c["c"]))]]
        rho={(1,0):F(1)};one=add(const(1),scale(rho,-1))
        drop1={(0,1):a};drop0={(0,1):b}
        domain=tuple(F(str(c[k])) for k in ("rhoFrom","rhoTo","dropFrom","dropTo"))
        l,h,d,e=domain;area=(h-l)*(e-d)
        pairs=[[(m,k) for m in range(n+1) for k in range(m+1)] for n in ns]
        obs=[];mass=[{},{}]
        for o in product(*pairs):
            p=[]
            for x in range(2):
                g=[group(n,m,k,u[x][i],drop1,drop0) for i,(n,(m,k)) in enumerate(zip(ns,o))]
                ind=prod([add(mul(one,t[0]),mul(rho,t[1])) for t in g])
                shared=add(mul(one,prod([t[0] for t in g])),mul(rho,prod([t[1] for t in g])))
                p.append(scale(add(scale(ind,1-cross),scale(shared,cross)),pi if x else 1-pi))
                mass[x]=add(mass[x],p[-1])
            obs.append((add(*p),[total(scale(p[x],costs[x][a]) for x in range(2)) for a in range(3)]))
        equal(mass,[const(1-pi),const(pi)])
        equal(len(obs),v["size"])
        corners=[]
        for r,t in product((l,h),(d,e)):
            loss=coverage=F(0)
            for m,risk in obs:
                values=[val(z,r,t) for z in risk]
                act=min(range(3),key=lambda j:values[j])
                loss+=values[act]
                if act!=2:coverage+=val(m,r,t)
            corners.append([loss,coverage])
        equal(corners,[[decode(z) for z in row] for row in v["corners"]])
        equal([corners[3][i]-corners[2][i]-corners[1][i]+corners[0][i] for i in range(2)],list(map(decode,v["contrasts"])))
        boxes=[];areas={"loss":{},"coverage":{}}
        for z in v["regions"]:
            box=tuple(decode(z[k]) for k in ("rhoLo","rhoHi","from","to"))
            r0,r1,d0,d1=box
            assert l<=r0<r1<=h and d<=d0<d1<=e
            assert all(min(r1,y[1])<=max(r0,y[0]) or min(d1,y[3])<=max(d0,y[2]) for y in boxes)
            boxes.append(box);weight=(r1-r0)*(d1-d0)/area;equal(weight,decode(z["weight"]))
            if z["status"]=="stable_policy":
                stable+=1;equal(len(z["actions"]),len(obs))
                equal(z["ambiguous"],0)
                risk={};coverage={}
                for a,(m,rr) in zip(z["actions"],obs):
                    assert 0<=a<=2
                    for b0 in range(3):
                        if a==b0:continue
                        cc=control(add(rr[b0],scale(rr[a],-1)),box,B,N)
                        assert min(cc)>=0 and (b0>a or max(cc)>0)
                        checks+=1
                    risk=add(risk,rr[a])
                    if a!=2:coverage=add(coverage,m)
                for k,pol in [("loss",risk),("coverage",coverage)]:
                    cc=control(deriv(pol),box,B-1,N-1);lo,hi=min(cc),max(cc)
                    equal(lo,decode(z[k]["lower"]));equal(hi,decode(z[k]["upper"]))
                    equal(signature(lo,hi),z[k]["sign"])
            else:
                unresolved+=1;assert z["ambiguous"]>0 and z["actions"] is None
                for k in areas:equal(z[k]["sign"],"unresolved");equal(z[k]["lower"],None);equal(z[k]["upper"],None)
            for k in areas:
                s=z[k]["sign"];areas[k][s]=areas[k].get(s,F(0))+weight
        for k in areas:
            equal(sum(areas[k].values()),F(1))
            equal(areas[k],{s:decode(x) for s,x in v["areas"][k].items()})
    return {"cases":len(data),"exact_checks":checks,"stable_cells":stable,"unresolved_policy_cells":unresolved,
            "scope":"independent monomial construction, exact corner decisions, certified actions and mixed derivative envelopes, disjoint rectangle cover; unresolved cells not proved to contain a switch"}
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(verify(data),indent=2))
