"""Independent four-state forward masses, pathwise resource audit, exact short minimax."""
import json, sys, math, itertools, statistics
def near(a,b):
    assert math.isclose(a,b,abs_tol=1e-8,rel_tol=1e-9),(a,b)
def loss(c,a,x):
    return c["c"] if a==2 else c["b"]*x if a==0 else c["d"] if x else c["f"]
def band(v,r):
    return [max(0,v-r),min(1,v+r)]
def mix(v,w):
    return (1-w)*v[0]+w*v[1]
def model(c):
    def rates(p,q,r):
        return band(p,r),band(q,r)[::-1]
    a=[dict(kind="wait",name="Ожидание",delay=1,cost=0,P01=rates(c["p01"],c["p10"],c["transitionRadius"])[0],P10=rates(c["p01"],c["p10"],c["transitionRadius"])[1])]
    for i,v in enumerate(c["pomdpAgents"]):
        p,q,r=v.get("p01",c["p01"]),v.get("p10",c["p10"]),v.get("transitionRadius",c["transitionRadius"])
        p,q=rates(p,q,r);cap=v.get("capacity",30)
        a.append(dict(v,kind="query",index=i,quota=min(30 if c["pomdpRepeat"] else 1,v.get("quota",30)),capacity=cap,initialTokens=v.get("initialTokens",cap),refill=v.get("refill",0),units=v.get("units",1),cooldown=v.get("cooldown",0),initialBusy=v.get("initialBusy",0),busy=v.get("busy",[]),P01=v.get("regimeP01",p),P10=v.get("regimeP10",q),U0=v.get("regimeU0",band(v["u0"],v["radius"])),U1=v.get("regimeU1",band(v["u1"],v["radius"])[::-1]),AV=v.get("regimeAvailability",[v["availability"]]*2)))
    if c["pomdpIntervention"]:
        p,q=rates(c["pomdpControlP01"],c["pomdpControlP10"],c["pomdpControlRadius"])
        a.append(dict(kind="control",name="Сдерживание",delay=c["pomdpControlDelay"],cost=c["pomdpControlCost"],P01=p,P10=q))
    for v in a:
        M=[]
        for i in range(4):
            z,x=divmod(i,2)
            X=v["P01"][z] if x==0 else 1-v["P10"][z]
            Z=c["pomdpRegime01"] if z==0 else 1-c["pomdpRegime10"]
            M.append([(1-X)*(1-Z),X*(1-Z),(1-X)*Z,X*Z])
        T=[[float(i==j) for j in range(4)] for i in range(4)]
        for _ in range(v["delay"]):T=[[sum(T[i][k]*M[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
        v["T"]=T
        v["O"]=[]
        for i in range(4):
            z,x=divmod(i,2)
            if v["kind"]=="query":
                u=(v["U1"] if x else v["U0"])[z]; av=v["AV"][z];v["O"].append([av*(1-u),av*u,1-av])
            else:v["O"].append([1.])
    return a
def init(c,a):
    agents=[v for v in a if v["kind"]=="query"]
    return dict(time=0,budget=c["pomdpResourceBudget"],queries=c["pomdpResourceQueries"],tokens=[v["initialTokens"] for v in agents],counts=[0]*len(agents),ready=[v["initialBusy"] for v in agents])
def advance(c,actions,a,r):
    t=r["time"];end=t+a["delay"]
    if end>c["pomdpHorizon"]:return None
    s={k:list(v) if isinstance(v,list) else v for k,v in r.items()};s["time"]=end
    if a["kind"]=="query":
        i=a["index"];u=a["units"]
        if not(r["budget"]>=u and r["queries"]>0 and r["tokens"][i]>=u and r["counts"][i]<a["quota"] and t>=r["ready"][i] and all(end<=l or t>=h for l,h in a["busy"])):return None
        s["budget"]-=u;s["queries"]-=1;s["tokens"][i]-=u;s["counts"][i]+=1;s["ready"][i]=end+a["cooldown"]
    for v in actions:
        if v["kind"]=="query":
            i=v["index"];s["tokens"][i]=min(v["capacity"],s["tokens"][i]+v["refill"]*a["delay"])
    return s
def initial(c):
    return [[1-c["prior"],c["prior"],0.,0.],[0.,0.,1-c["prior"],c["prior"]]]
def branches(a,m):
    v=[[sum(r[i]*a["T"][i][j] for i in range(4)) for j in range(4)] for r in m]
    return [[[r[j]*a["O"][j][y] for j in range(4)] for r in v] for y in range(len(a["O"][0]))]
def interval(m,W):
    q=[]
    for w in W:
        p=[mix([m[0][j],m[1][j]],w) for j in range(4)]
        if sum(p)>0:q.append((p[1]+p[3])/sum(p))
    return [max(0,min(q)),min(1,max(q))] if q else [0,1]
def safe(c,I):
    lo,hi=I;e=8*sys.float_info.epsilon*max(1,c["b"],c["f"],c["d"],c["safetyRisk"])
    r0=c["b"]*hi;r1=c["f"]+(c["d"]-c["f"])*lo
    if r0+e<c["f"]+(c["d"]-c["f"])*hi and r0<=c["safetyRisk"]:return [2,0]
    if r1+e<c["b"]*lo and r1<=c["safetyRisk"]:return [2,1]
    return [2]
def costs(c,m,a):
    return tuple(sum(r[j]*loss(c,a,j%2) for j in range(4)) for r in m)
def exact(c,A,W):
    # Independent exhaustive pair enumeration; Pareto reduction only after
    # constructing each complete combination of child vectors.
    def prune(a):
        u=sorted(set(a));front=[]
        for x,y in u:
            if not front or y<front[-1][1]:front.append((x,y))
        return front
    def solve(m,r):
        if not any(map(sum,m)):return [(0.,0.)]
        F=[costs(c,m,a) for a in safe(c,interval(m,W))]
        for a in A:
            s=advance(c,A,a,r)
            if s is None:continue
            children=[solve(v,s) for v in branches(a,m)]
            ch=[sum(row)*(a["cost"]+c["waitCost"]*a["delay"]) for row in m]
            F.extend((ch[0]+sum(v[0] for v in q),ch[1]+sum(v[1] for v in q)) for q in itertools.product(*children))
        return prune(F)
    return min(max(mix(v,w) for w in W) for v in solve(initial(c),init(c,A)))
def audit(c,r):
    A=model(c);W=band(c["pomdpRegimePrior"],c["pomdpRegimeRadius"])
    for a,b in zip(A,r["resources"]["actions"]):
        for k in ["T","O"]:
            for u,v in zip(a[k],b[k]):
                for x,y in zip(u,v):near(x,y)
                near(sum(u),1)
    for k,row in zip(W,r["resources"]["mixture"]):near(k,row)
    n=len(c["pomdpAgents"]);paths=0
    for name,row,rec in zip(["immediate","one","nominal","selected"],r["summary"],r["resources"]["policyStats"]):
        plan=r["plans"][name];out=[dict.fromkeys(["decisionLoss","acquisitionCost","waitingCost","coverage","miss","false","delay","queries","controls","units","missing"],0.) for _ in range(2)]
        counts=[[0.]*n for _ in range(2)];units=[[0.]*n for _ in range(2)];maxcounts=[0]*n;maxu=maxq=maxt=leaves=0
        terminal_mass=[0.,0.]
        def visit(v,m,s):
            nonlocal maxu,maxq,maxt,leaves
            assert v["resource"]==s and v["t"]==s["time"]
            I=interval(m,W)
            for x,y in zip(I,v["I"]):near(x,y)
            if v["type"]=="stop":
                a=v["a"];assert a in safe(c,I)
                leaves+=1;maxu=max(maxu,c["pomdpResourceBudget"]-s["budget"]);maxq=max(maxq,c["pomdpResourceQueries"]-s["queries"]);maxt=max(maxt,s["time"])
                for j,q in enumerate(s["counts"]):maxcounts[j]=max(maxcounts[j],q)
                for z,ms in enumerate(m):
                    q=out[z];p=sum(ms);terminal_mass[z]+=p
                    q["decisionLoss"]+=costs(c,[ms],a)[0];q["coverage"]+=p*(a!=2);q["miss"]+=(ms[1]+ms[3])*(a==0);q["false"]+=(ms[0]+ms[2])*(a==1)
                return
            a=A[v["i"]];next=advance(c,A,a,s);assert next is not None
            B=branches(a,m);assert len(B)==len(v["children"])
            for z,ms in enumerate(m):
                q=out[z];p=sum(ms);q["acquisitionCost"]+=p*a["cost"];q["waitingCost"]+=p*c["waitCost"]*a["delay"];q["delay"]+=p*a["delay"]
                if a["kind"]=="query":
                    j=a["index"];q["queries"]+=p;q["units"]+=p*a["units"];q["missing"]+=sum(B[2][z]);counts[z][j]+=p;units[z][j]+=p*a["units"]
                if a["kind"]=="control":q["controls"]+=p
            for child,mm in zip(v["children"],B):visit(child,mm,next)
        visit(plan,initial(c),init(c,A));paths+=leaves
        for z in range(2):
            q=out[z];q["loss"]=q["decisionLoss"]+q["acquisitionCost"]+q["waitingCost"];near(terminal_mass[z],1)
            for k,val in q.items():near(val,rec["conditional"][z][k])
            for i in range(n):near(counts[z][i],rec["conditional"][z]["agentCounts"][i]);near(units[z][i],rec["conditional"][z]["agentUnits"][i])
        for k in out[0]:near(row[k],mix([v[k] for v in out],c["pomdpRegimePrior"]))
        risks=[mix([v["loss"] for v in out],w) for w in W]
        near(row["upperRisk"],max(risks))
        for a,v in zip(risks,rec["endpoint"]):near(a,v["loss"])
        assert (maxu,maxq,maxt,maxcounts)==(rec["maxUnits"],rec["maxQueries"],rec["maxTime"],rec["maxCounts"])
        assert maxu<=c["pomdpResourceBudget"] and maxq<=c["pomdpResourceQueries"] and maxt<=c["pomdpHorizon"]
    near(r["upperBound"],r["summary"][-1]["upperRisk"]);near(r["optimalityGap"],r["upperBound"]-r["lowerBound"])
    assert r["lowerBound"]<=r["upperBound"]+1e-8
    for a,b in zip(r["resources"]["history"],r["resources"]["history"][1:]):
        assert b["lower"]>=a["lower"]-1e-8 and b["upper"]<=a["upper"]+1e-8
    checked=c["pomdpHorizon"]<=3
    if checked:
        v=exact(c,A,W);assert r["lowerBound"]<=v+1e-8 and v<=r["upperBound"]+1e-8,(v,r["lowerBound"],r["upperBound"])
        if r["resources"]["fullDepth"]:near(v,r["upperBound"])
    return paths,checked
if __name__=="__main__":
    n=units=paths=short=resolved=strict=nominal_strict=full=0;gaps=[];diff=[];by={}
    for line in open(sys.argv[1],encoding="utf-8"):
        q=json.loads(line);c=q["c"];r=q["result"];n+=1
        p,s=audit(c,r);paths+=p;short+=s;units+=1
        resolved+=r["resources"]["status"]=="tolerance";full+=r["resources"]["fullDepth"];gaps.append(r["optimalityGap"])
        if q["ablation"] is not None:
            v=q["ablation"];p,s=audit(q["relaxed"],v);paths+=p;short+=s;units+=1
            g=r["lowerBound"]-v["upperBound"];strict+=g>1e-8
            nominal_strict+=r["summary"][-1]["upperRisk"]<r["summary"][2]["upperRisk"]-1e-8
            d=r["upperBound"]-v["upperBound"];diff.append(d)
            key=str(c["pomdpHorizon"]);z=by.setdefault(key,dict(n=0,resolved=0,strict=0,full=0,gap=0.))
            z["n"]+=1;z["resolved"]+=r["resources"]["status"]=="tolerance";z["strict"]+=g>1e-8;z["full"]+=r["resources"]["fullDepth"];z["gap"]+=r["optimalityGap"]
    for z in by.values():z["meanGap"]=z.pop("gap")/z["n"]
    print("E2.28_INDEPENDENT "+json.dumps(dict(configurations=n,units=units,terminalPaths=paths,exactShort=short,resolved=resolved,fullDepth=full,strictResourcePenalty=strict,strictMinimaxVsNominal=nominal_strict,meanGap=statistics.mean(gaps),meanUpperDifference=statistics.mean(diff) if diff else None,byHorizon=by)))
