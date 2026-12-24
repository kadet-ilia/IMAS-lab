"""Independent exact Fraction reference for arbitrary bilinear joint laws.
Verifies all certified open cells, partition, fixed policy and corner contrasts."""
import json,sys,itertools
from fractions import Fraction as F
from pathlib import Path
def q(v):return F(v["numerator"]+"/"+v["denominator"])
def f(v):return F(str(v))
def interp(v,t,s):return (1-t)*(1-s)*v[0]+(1-t)*s*v[1]+t*(1-s)*v[2]+t*s*v[3]
def delta(v):return v[3]-v[2]-v[1]+v[0]
def sign(v):return "positive" if v>0 else "negative" if v<0 else "zero"
def verify(folder):
    configs=regions=states=checks=0
    for file in sorted(Path(folder).glob("run-*.json")):
        r=json.loads(file.read_text(encoding="utf-8"))["result"];c=r["appliedModel"];K=r["K"];configs+=1;states+=K
        pi=f(c["prior"]);cost=[[F(0),f(c["f"]),f(c["c"])],[f(c["b"]),f(c["d"]),f(c["c"])]]
        P=[[[F(v,sum(a))*(pi if x else 1-pi) for v in a] for x,a in enumerate(w)] for w in r["weights"]]
        assert all(sum(a[0])+sum(a[1])==1 for a in P)
        M=[[p[0][i]+p[1][i] for p in P] for i in range(K)]
        R=[[[sum(p[x][i]*cost[x][a] for x in range(2)) for p in P] for a in range(3)] for i in range(K)]
        fixed=[]
        for i,z in enumerate(R):
            js=[j for j in range(4) if M[i][j]>0]
            eligible=[a for a in [0,1] if js and all(z[a][j]<z[1-a][j] and z[a][j]<=z[2][j] for j in js)]
            fixed.append(eligible[0] if eligible else 2)
        assert fixed==r["fixed"];checks+=K
        def corner(A,j):return [sum(R[i][a][j] for i,a in enumerate(A)),sum(M[i][j] for i,a in enumerate(A) if a!=2)]
        B=[corner([min(range(3),key=lambda a:(R[i][a][j],a)) for i in range(K)],j) for j in range(4)]
        C=[corner(fixed,j) for j in range(4)]
        assert B==[[q(v) for v in a] for a in r["corners"]["bayes"]]
        assert C==[[q(v) for v in a] for a in r["corners"]["fixed"]];checks+=16
        area=[dict(positive=F(0),negative=F(0),zero=F(0),unresolved=F(0)) for _ in range(2)]
        boxes=[]
        for z in r["regions"]:
            l,h,d,e=map(q,z["box"]);w=(h-l)*(e-d);assert 0<=l<h<=1 and 0<=d<e<=1 and w==q(z["weight"])
            Q=list(itertools.product([l,h],[d,e]));boxes.append((l,h,d,e));regions+=1
            if z["actions"] is None:
                assert z["ambiguous"]>0 and z["depth"]==c["jiDepth"] and z["derivative"] is None
                for a in area:a["unresolved"]+=w
                continue
            A=z["actions"];assert z["ambiguous"]==0 and len(A)==K
            for i,a in enumerate(A):
                for b in range(3):
                    if a==b:continue
                    v=[interp(R[i][b],t,s)-interp(R[i][a],t,s) for t,s in Q]
                    assert min(v)>=0 and (b>a or max(v)>0);checks+=4
            D=[sum(delta(R[i][a]) for i,a in enumerate(A)),sum(delta(M[i]) for i,a in enumerate(A) if a!=2)]
            assert D==[q(v) for v in z["derivative"]];checks+=2
            for a,v in zip(area,D):a[sign(v)]+=w
        assert all(sum(v.values())==1 for v in area)
        # Exact non-overlap; complete area then implies full cover up to edges.
        for i,(l,h,d,e) in enumerate(boxes):
            for L,H,D,E in boxes[:i]:assert min(h,H)<=max(l,L) or min(e,E)<=max(d,D)
        for a,b in zip(area,r["areas"]):assert a=={k:q(v) for k,v in b.items()};checks+=4
        for k,T in enumerate([B,C]):
            for j in range(2):
                v=delta([a[j] for a in T]);s=r["summary"][2*k+j];assert sign(v)==s["sign"] and abs(float(v)-s["contrast"])<1e-10;checks+=2
    assert configs
    return dict(configurations=configs,regions=regions,states=states,exact_checks=checks)
if __name__=="__main__":print(json.dumps(verify(sys.argv[1]),indent=2))
