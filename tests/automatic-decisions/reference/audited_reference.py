"""Independent SciPy LP and exhaustive one-step policy reference."""
import itertools as it
import json
import math
import sys
import numpy as np
from scipy.optimize import linprog


def joint(x):
    shape, h, alpha = x["shape"], np.array(x["h"]), x["alpha"]
    K = math.prod(shape)
    result = []
    for counts in x["counts"]:
        p = np.array(counts, dtype=float) / sum(counts)
        r = min(1., math.sqrt((K * math.log(2) + math.log(2 / alpha)) / (2 * sum(counts))))
        matrix = p.reshape(shape)
        product = np.outer(matrix.sum(axis=1), matrix.sum(axis=0)).ravel()
        tv = np.abs(p-product).sum()/2
        upper = min(1., tv + r + 1 - (1-r)**len(shape))
        eye = np.eye(K)
        A = np.block([[eye, -eye], [-eye, -eye], [np.zeros((1,K)), np.ones((1,K))]])
        b = np.r_[p,-p,2*r]
        eq = np.r_[np.ones(K),np.zeros(K)][None,:]
        extrema=[]
        for sign in [1,-1]:
            sol=linprog(np.r_[sign*h,np.zeros(K)],A_ub=A,b_ub=b,A_eq=eq,b_eq=[1],bounds=(0,None),method="highs")
            if not sol.success:
                raise RuntimeError(sol.message)
            extrema.append(sign*sol.fun)
        result += [tv, upper, *extrema]
    return result


def observed(x):
    hist, alpha, ix=x["hist"],x["alpha"],x["ix"]
    M=[sum(row[0]) for row in hist]
    N=sum(M); K=sum(len(a) for row in hist for a in row)
    r=math.sqrt(math.log(4/alpha)/(2*N))
    prior=[max(0,M[1]/N-r),min(1,M[1]/N+r)]
    l=[]; h=[]
    for row,n in zip(hist,M):
        rad=math.sqrt(math.log(4*K/alpha)/(2*n))
        a=[];b=[]
        for g, counts in enumerate(row):
            p=np.array(counts)/n
            bounds=list(zip(np.maximum(0,p-rad),np.minimum(1,p+rad)))
            obj=np.eye(len(p))[ix[g]]
            v=[]
            for sign in [1,-1]:
                sol=linprog(sign*obj,A_eq=np.ones((1,len(p))),b_eq=[1],bounds=bounds,method="highs")
                if not sol.success:
                    raise RuntimeError(sol.message)
                v.append(sign*sol.fun)
            a.append(v[0]);b.append(v[1])
        l.append(math.prod(a));h.append(math.prod(b))
    def bayes(p,a,b,default):
        z=(1-p)*a+p*b
        return p*b/z if z else default
    # In these inputs p is strictly interior and upper likelihoods are positive.
    return prior+[bayes(prior[0],h[0],l[1],0),bayes(prior[1],l[0],h[1],1)]


def fixed(x):
    p=x["prior"]; b=x["b"];f=x["f"];d=x["d"];c=x["c"];cap=x["safetyRisk"];wait=x["waitCost"]
    def band(v,r): return max(0,v-r),min(1,v+r)
    A=band(x["p01"],x["transitionRadius"]);B=band(x["p10"],x["transitionRadius"])
    transitions=[(x["p01"],x["p10"]),(A[1],B[0]),(A[0],B[1])]
    def pred(a,b): return (1-p)*a+p*(1-b)
    ps=[pred(a,b) for a,b in transitions]
    vals=[pred(a,b) for a,b in it.product(A,B)]; I=(min(vals),max(vals))
    def risk(a,q): return [b*q,f+(d-f)*q,c][a]
    def safe(interval):
        l,h=interval
        ans=[2]
        if b*h < f+(d-f)*h-1e-14 and b*h<=cap+1e-14: ans.append(0)
        elif f+(d-f)*l < b*l-1e-14 and f+(d-f)*l<=cap+1e-14: ans.append(1)
        return ans
    values=[risk(a,p) for a in safe((p,p))]
    values += [wait+max(risk(a,q) for q in ps) for a in safe(I)]
    for agent in x["pomdpAgents"]:
        U=band(agent["u0"],agent["radius"]);V=band(agent["u1"],agent["radius"]);av=agent["availability"]
        laws=[(agent["u0"],agent["u1"]),(U[1],V[0]),(U[0],V[1])]
        def likelihood(y,u,v): return (1-u,1-v) if y==0 else (u,v)
        allowed=[]
        for y in [0,1,2]:
            if y==2:
                interval=I
            else:
                q=[]
                for z,u,v in it.product(I,U,V):
                    l0,l1=likelihood(y,u,v);den=(1-z)*l0+z*l1
                    if den:q.append(z*l1/den)
                interval=(min(q),max(q)) if q else (0,1)
            allowed.append(safe(interval))
        for acts in it.product(*allowed):
            R=[]
            for z,(u,v) in zip(ps,laws):
                total=wait+agent["cost"]
                for y,a in enumerate(acts):
                    if y==2: mass=1-av;total+=mass*risk(a,z)
                    else:
                        l0,l1=likelihood(y,u,v);den=(1-z)*l0+z*l1
                        if den:total+=av*den*risk(a,z*l1/den)
                R.append(total)
            values.append(max(R))
    return [min(values)]


def main():
    cases=json.load(sys.stdin);stats={};fail=[]
    for i,case in enumerate(cases):
        kind=case["kind"]
        expected=np.array({"joint":joint,"observed":observed,"fixed":fixed}[kind](case["input"]))
        actual=np.array(case["actual"])
        err=float(np.max(np.abs(expected-actual)))
        s=stats.setdefault(kind,{"cases":0,"values":0,"maxAbsError":0.})
        s["cases"]+=1;s["values"]+=len(expected);s["maxAbsError"]=max(s["maxAbsError"],err)
        if not math.isfinite(err) or err>1e-8:fail.append({"index":i,"kind":kind,"error":err,"expected":expected.tolist(),"actual":actual.tolist()})
    print(json.dumps({"cases":len(cases),"byKind":stats,"failures":fail}))


if __name__=="__main__":
    main()
