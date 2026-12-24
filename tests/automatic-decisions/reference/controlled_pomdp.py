"""Independent forward-state mass calculation, exact small envelope and finite-law front."""
import json, sys, math, itertools, statistics
from functools import lru_cache

def near(a,b):
    assert math.isclose(a,b,abs_tol=1e-8,rel_tol=1e-9),(a,b)

def cost(c,a,x):
    return c["c"] if a==2 else c["b"]*x if a==0 else c["d"] if x else c["f"]

def matrices(actions,theta):
    i=0; result=[]
    for a in actions:
        p,q=theta[i:i+2]; i+=2
        # Independently multiply the transition matrix.
        M=[[1.,0.],[0.,1.]]
        T=[[1-p,p],[q,1-q]]
        for _ in range(a["delay"]):
            M=[[sum(M[j][k]*T[k][l] for k in range(2)) for l in range(2)] for j in range(2)]
        if a["kind"]=="query":
            u,v=theta[i:i+2]; i+=2; av=a["availability"]
            O=[[av*(1-u),av*u,1-av],[av*(1-v),av*v,1-av]]
        else: O=[[1.],[1.]]
        result.append((M,O))
    return result

def evaluate(c,actions,plan,theta):
    """Use forward mass on public DAG, not the JS backward two-state recurrence."""
    mats=matrices(actions,theta)
    graph=plan.get("states")
    if graph is None:
        graph={}
        def register(v,t,path):
            graph[path]={**v,"t":t}
            if v["type"]!="stop":
                graph[path]["children"]=[register(w,t-actions[v["i"]]["delay"],path+str(i)) for i,w in enumerate(v["children"])]
            return path
        root=register(plan,c["pomdpHorizon"],"r")
    else: root=plan["root"]
    masses={root:[1-c["prior"],c["prior"]]}
    out={k:0. for k in ["decisionLoss","acquisitionCost","waitingCost","coverage","miss","false","delay","queries","controls"]}
    for key,v in sorted(graph.items(),key=lambda z:-z[1]["t"]):
        mass=masses.get(key,[0.,0.]); w=sum(mass)
        if v["type"]=="stop":
            a=v["a"]; out["decisionLoss"]+=sum(mass[x]*cost(c,a,x) for x in range(2)); out["coverage"]+=w*(a!=2)
            out["miss"]+=mass[1]*(a==0);out["false"]+=mass[0]*(a==1)
        else:
            a=actions[v["i"]];M,O=mats[v["i"]]
            out["acquisitionCost"]+=w*a["cost"];out["waitingCost"]+=w*c["waitCost"]*a["delay"];out["delay"]+=w*a["delay"]
            out["queries"]+=w*(a["kind"]=="query");out["controls"]+=w*(a["kind"]=="control")
            pred=[sum(mass[x]*M[x][z] for x in range(2)) for z in range(2)]
            for y,k in enumerate(v["children"]):
                acc=masses.setdefault(k,[0.,0.])
                for z in range(2):acc[z]+=pred[z]*O[z][y]
    out["loss"]=out["decisionLoss"]+out["acquisitionCost"]+out["waitingCost"]
    return out

def terminal(c,I):
    l,h=I; eps=8*sys.float_info.epsilon*max(1,c["b"],c["f"],c["d"],c["safetyRisk"])
    r0=c["b"]*h;r1=c["f"]+(c["d"]-c["f"])*l
    a=0 if r0+eps<c["f"]+(c["d"]-c["f"])*h and r0<=c["safetyRisk"] else 1 if r1+eps<c["b"]*l and r1<=c["safetyRisk"] else 2
    return [2] if a==2 else [2,a]

def intervals(I,a):
    l,h=I
    for _ in range(a["delay"]):
        q=[(1-p)*x+p*(1-y) for p,x,y in itertools.product((l,h),a["A"],a["B"])]
        l,h=max(0,min(q)),min(1,max(q))
    if a["kind"]!="query":return [(l,h)],None
    q=[(1-p)*x+p*y for p,x,y in itertools.product((l,h),a["U"],a["V"])]
    def post(U,V):
        z=[p*y/((1-p)*x+p*y) for p,x,y in itertools.product((l,h),U,V) if (1-p)*x+p*y>0]
        return (max(0,min(z)),min(1,max(z))) if z else (0.,1.)
    return [post([1-v for v in a["U"]],[1-v for v in a["V"]]),post(a["U"],a["V"]),(l,h)],(a["availability"]*min(q),a["availability"]*max(q))

def exact_envelope(c,actions):
    @lru_cache(None)
    def dp(t,mask,l,h):
        best=min(max((1-p)*cost(c,k,0)+p*cost(c,k,1) for p in (l,h)) for k in terminal(c,(l,h)))
        for a in actions:
            bit=1<<a["index"] if a["kind"]=="query" and not c["pomdpRepeat"] else 0
            if a["delay"]>t or mask&bit:continue
            children,pr=intervals((l,h),a)
            v=[dp(t-a["delay"],mask|bit,*I) for I in children]
            q=v[0] if pr is None else (1-a["availability"])*v[2]+max((a["availability"]-p)*v[0]+p*v[1] for p in pr)
            best=min(best,a["cost"]+c["waitCost"]*a["delay"]+q)
        return best
    return dp(c["pomdpHorizon"],0,c["prior"],c["prior"])

def audit(c,r):
    a=r["controlled"]["actions"]; z=r["controlled"]; box=z["box"]
    assert r["lowerBound"]<=r["upperBound"]+1e-8
    near(r["optimalityGap"],r["upperBound"]-r["lowerBound"])
    assert z["status"]!="tolerance" or r["optimalityGap"]<=z["tolerance"]+1e-8
    plans=[r["plans"]["immediate"],r["plans"]["grid"]]+([r["plans"]["rectangle"]] if "rectangle" in r["plans"] else [])+[r["plans"]["selected"]]
    for row,p in zip(r["summary"],plans):
        n=evaluate(c,a,p,z["nominalVector"]);s=evaluate(c,a,p,z["stressVector"])
        for k,v in n.items():near(row[k],v)
        near(row["stressLoss"],s["loss"]);near(row["stressCoverage"],s["coverage"])
        assert n["loss"]<=row["upperRisk"]+1e-8 and s["loss"]<=row["upperRisk"]+1e-8
        assert n["delay"]<=c["pomdpHorizon"]+1e-8
    if z["rectangleExact"] is not None:near(z["rectangleExact"]["value"],exact_envelope(c,a))
    for j in range(11):
        theta=[l+(h-l)*((j+i)%11)/10 for i,(l,h) in enumerate(box)]
        assert evaluate(c,a,plans[-1],theta)["loss"]<=r["upperBound"]+1e-8
    for prev,next in zip(z["history"],z["history"][1:]):
        assert next["lower"]>=prev["lower"]-1e-8 and next["upper"]<=prev["upper"]+1e-8
    return z["rectangleExact"] is not None

if __name__=="__main__":
    n=units=exact=resolved=long=control=separated=0; gains=[];gaps=[]; by={}
    for line in open(sys.argv[1],encoding="utf-8"):
        q=json.loads(line);c=q["c"];r=q["result"];n+=1
        exact+=audit(c,r);units+=1
        resolved+=r["controlled"]["status"]=="tolerance";long+=c["pomdpHorizon"]>5
        control+=r["summary"][-1]["firstAction"]=="Сдерживание";gaps.append(r["optimalityGap"])
        if q["ablation"] is not None:
            v=q["ablation"];exact+=audit({**c,"pomdpIntervention":False},v);units+=1
            g=v["lowerBound"]-r["upperBound"];separated+=g>1e-8
            gains.append(v["upperBound"]-r["upperBound"])
            key=str(c["pomdpHorizon"]); row=by.setdefault(key,{"n":0,"resolved":0,"control":0,"gap":0.,"separated":0})
            row["n"]+=1;row["resolved"]+=r["controlled"]["status"]=="tolerance";row["control"]+=r["summary"][-1]["firstAction"]=="Сдерживание";row["gap"]+=r["optimalityGap"];row["separated"]+=g>1e-8
    for row in by.values():row["meanGap"]=row.pop("gap")/row["n"]
    print("E2.27_INDEPENDENT "+json.dumps(dict(configurations=n,units=units,exactEnvelopes=exact,resolved=resolved,long=long,controlFirst=control,strictBenefitBounds=separated,meanGap=statistics.mean(gaps),meanUpperDifference=statistics.mean(gains) if gains else None,byHorizon=by)))
