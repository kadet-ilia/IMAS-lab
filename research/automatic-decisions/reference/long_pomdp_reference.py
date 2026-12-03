"""Independent E2.47 replay: transition kernels, oracle grid, AND/OR proof,
short exact minimax, policy constraints and direct risk accounting.
No JavaScript execution or random number reconstruction.
"""
from pathlib import Path
from functools import lru_cache
import json, math, sys
import numpy as np

def clip(v):return max(0.,min(1.,v))
def band(v,r):return [clip(v-r),clip(v+r)]
def kernels(c):
    def rates(p,q,r):return band(p,r),band(q,r)[::-1]
    a=[dict(kind="wait",name="Ожидание",delay=1,cost=0,P01=rates(c["p01"],c["p10"],c["transitionRadius"])[0],P10=rates(c["p01"],c["p10"],c["transitionRadius"])[1])]
    for i,v in enumerate(c["pomdpAgents"]):
        p,q=rates(v.get("p01",c["p01"]),v.get("p10",c["p10"]),v.get("transitionRadius",c["transitionRadius"]))
        capacity=v.get("capacity",30)
        a.append(dict(v,kind="query",index=i,quota=min(30 if c["pomdpRepeat"] else 1,v.get("quota",30)),capacity=capacity,initialTokens=v.get("initialTokens",capacity),refill=v.get("refill",0),units=v.get("units",1),cooldown=v.get("cooldown",0),initialBusy=v.get("initialBusy",0),busy=v.get("busy",[]),P01=v.get("regimeP01",p),P10=v.get("regimeP10",q),U0=v.get("regimeU0",band(v["u0"],v["radius"])),U1=v.get("regimeU1",band(v["u1"],v["radius"])[::-1]),AV=v.get("regimeAvailability",[v["availability"]]*2)))
    if c["pomdpIntervention"]:
        p,q=rates(c["pomdpControlP01"],c["pomdpControlP10"],c["pomdpControlRadius"])
        a.append(dict(kind="control",name="Сдерживание",delay=c["pomdpControlDelay"],cost=c["pomdpControlCost"],P01=p,P10=q))
    for v in a:
        T=np.empty((4,4))
        for i in range(4):
            z,x=divmod(i,2);p=v["P01"][z] if x==0 else 1-v["P10"][z]
            q=c["pomdpRegime01"] if z==0 else 1-c["pomdpRegime10"]
            T[i]=[(1-p)*(1-q),p*(1-q),(1-p)*q,p*q]
        v["T"]=np.linalg.matrix_power(T,v["delay"])
        if v["kind"]=="query":
            u=np.array([v["U0"][0],v["U1"][0],v["U0"][1],v["U1"][1]]);av=np.repeat(v["AV"],2)
            v["O"]=np.column_stack([av*(1-u),av*u,1-av])
        else:v["O"]=np.ones((4,1))
    models=[a]
    if c["longShift"]>0:
        d=c["longShift"];b=[]
        for v in a:
            T=v["T"].copy();T[:,0]*=1-d;T[:,2]*=1-d;T[:,1]+=d*v["T"][:,0];T[:,3]+=d*v["T"][:,2]
            O=v["O"].copy()
            if v["kind"]=="query":O[:,:2]=(1-d)*v["O"][:,:2]+d*v["O"][:,[1,0]]
            b.append(dict(v,T=T,O=O))
        models.append(b)
    w=sorted(set(band(c["pomdpRegimePrior"],c["pomdpRegimeRadius"])))
    p=c["prior"];m=np.array([[(1-z)*(1-p),(1-z)*p,z*(1-p),z*p] for _ in models for z in w])
    mid=np.zeros(len(m));mid[:len(w)]=[1.] if len(w)==1 else [(w[1]-c["pomdpRegimePrior"])/(w[1]-w[0]),(c["pomdpRegimePrior"]-w[0])/(w[1]-w[0])]
    model_index=np.repeat(np.arange(len(models)),len(w))
    return models,m,mid,model_index

def oracle(c,A,cost):
    H=c["pomdpHorizon"];Q=min(H,c["pomdpResourceQueries"]);G=c["longGrid"];p=np.linspace(0,1,G+1)
    V=np.empty((H+1,Q+1,2,G+1));F=np.empty((H+1,4))
    terminal=np.min((1-p[:,None])*cost[0]+p[:,None]*cost[1],axis=1)
    for t in range(H+1):
        F[t]=np.min(cost[np.arange(4)%2],axis=1)
        V[t]=terminal[None,None,:]
        for a in A:
            d=a["delay"];q=int(a["kind"]=="query")
            if d>t:continue
            price=a["cost"]+c["waitCost"]*d
            F[t]=np.minimum(F[t],price+a["T"]@F[t-d])
            for z in range(2):
                pred=(1-p[:,None])*a["T"][2*z]+p[:,None]*a["T"][2*z+1]
                for n in range(q,Q+1):
                    v=np.full(G+1,price,dtype=float)
                    for zz in range(2):
                        for y in range(a["O"].shape[1]):
                            pair=pred[:,2*zz:2*zz+2]*a["O"][2*zz:2*zz+2,y]
                            prob=pair.sum(axis=1);post=np.divide(pair[:,1],prob,out=np.zeros(G+1),where=prob>0)
                            v+=prob*np.interp(post,p,V[t-d,n-q,zz])
                    V[t,n,z]=np.minimum(V[t,n,z],v)
    return V,F

def verify(folder):
    checks=0;worst=0.;runs=0;configs=0;proof_nodes=0;policy_nodes=0;exact_cases=0
    def close(a,b,tol=5e-8):
        nonlocal checks,worst
        a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float)
        assert a.shape==b.shape,(a.shape,b.shape)
        if not a.size:return
        z=float(np.max(np.abs(a-b)));checks+=a.size;worst=max(worst,z);assert np.isfinite(z) and z<=tol,(z,a,b)
    for f in sorted(Path(folder).glob("run-*.json")):
        row=json.loads(f.read_text(encoding="utf-8"));configs+=1
        for label in ("small","large"):
            r=row[label];runs+=1;c=r["appliedModel"];l=r["long"];H=c["pomdpHorizon"];G=c["longGrid"]
            cost=np.array([[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]],float)
            models,m0,w0,mi=kernels(c);A=models[0];K=len(m0);N=len(c["pomdpAgents"])
            close(w0,l["nominal"]);close(m0,[s["mass"] for s in l["scenarios"]]);assert list(mi)==[s["model"] for s in l["scenarios"]]
            for k,aa in enumerate(models):
                for i,a in enumerate(aa):
                    z=l["models"][k]["actions"][i];close(a["T"],z["T"]);close(a["O"],z["O"]);close(a["T"].sum(axis=1),[1]*4);close(a["O"].sum(axis=1),[1]*4)
            O=[oracle(c,a,cost) for a in models]
            agents=A[1:N+1];min_units=min(a["units"] for a in agents)
            init=(0,c["pomdpResourceBudget"],c["pomdpResourceQueries"],tuple(a["initialTokens"] for a in agents),(0,)*N,tuple(a["initialBusy"] for a in agents))
            s0=(m0,init,0)
            def stop(s):
                m,_,delivered=s;mass=m.sum(axis=1);p=np.divide(m[:,1]+m[:,3],mass,out=np.zeros(K),where=mass>0)
                if not np.any(mass>0):a=2
                else:
                    lo=min(p[mass>0]);hi=max(p[mass>0]);theta=c["f"]/(c["b"]+c["f"]-c["d"]);cap=min(c["c"],c["safetyRisk"],c["safeRiskCap"])
                    a=0 if hi<theta and c["b"]*hi<=cap and c["safeAction0"] else 1 if lo>theta and c["f"]+(c["d"]-c["f"])*lo<=cap and c["safeAction1"] and delivered>=c["safeMinDelivered"] else 2
                return a,m@cost[np.arange(4)%2,a]
            def allowed(s):
                m,R,_=s;t,b,q,tok,n,ready=R
                if not np.any(m>0):return []
                out=[]
                for i,a in enumerate(A):
                    d=a["delay"]
                    if t+d>H:continue
                    if a["kind"]=="query":
                        j=a["index"]
                        if not(q>0 and b>=a["units"] and tok[j]>=a["units"] and n[j]<a["quota"] and t>=ready[j] and not any(t<h and t+d>lo for lo,h in a["busy"])):continue
                    out.append(i)
                return out
            def children(s,i):
                m,R,delivered=s;t,b,q,tok,n,ready=R;tok=list(tok);n=list(n);ready=list(ready);a=A[i];d=a["delay"]
                if a["kind"]=="query":
                    j=a["index"];q-=1;b-=a["units"];tok[j]-=a["units"];n[j]+=1;ready[j]=t+d+a["cooldown"]
                tok=tuple(min(v["capacity"],tok[j]+v["refill"]*d) for j,v in enumerate(agents))
                rr=(t+d,b,q,tok,tuple(n),tuple(ready))
                out=[]
                for y in range(a["O"].shape[1]):
                    mm=np.array([(m[k]@models[j][i]["T"])*models[j][i]["O"][:,y] for k,j in enumerate(mi)])
                    out.append((mm,rr,delivered+int(a["kind"]=="query" and y!=2)))
                return out
            def charge(s,i):return s[0].sum(axis=1)*(A[i]["cost"]+c["waitCost"]*A[i]["delay"])
            def optimistic(s):
                m,R,_=s;t=H-R[0];q=min(H,c["pomdpResourceQueries"],t,R[2],R[1]//min_units)
                out=[]
                for k,j in enumerate(mi):
                    V,F=O[j];v=0
                    for z in range(2):
                        a=m[k,2*z:2*z+2];mass=a.sum()
                        if mass>0:v+=mass*np.interp(a[1]/mass,np.linspace(0,1,G+1),V[t,q,z])
                    out.append(max(v,m[k]@F[t]))
                return np.array(out)
            perfect=max(m0[k]@O[j][1][H] for k,j in enumerate(mi))
            root_oracle=max(optimistic(s0));close([perfect,root_oracle],[l["perfectLower"],l["oracleLower"]])
            def replay(s,proof,w):
                nonlocal proof_nodes
                proof_nodes+=1
                _,v=stop(s);u=float(w@v);avail=allowed(s)
                lo=min(u,float(w@optimistic(s))) if avail else u
                if proof is None:return lo,u,1
                assert [z["i"] for z in proof]==avail
                lows=[u];ups=[u];nn=1
                for z in proof:
                    i=z["i"];kids=children(s,i);assert len(kids)==len(z["children"])
                    a=[replay(k,p,w) for k,p in zip(kids,z["children"])]
                    v=float(w@charge(s,i));lows.append(v+sum(t[0] for t in a));ups.append(v+sum(t[1] for t in a));nn+=sum(t[2] for t in a)
                return max(lo,min(lows)),min(ups),nn
            low=[root_oracle]
            for a in l["searches"]:
                w=np.array(a["weights"]);close(w.sum(),1);assert np.all(w>=0)
                lo,up,n=replay(s0,a["proof"],w);close([lo,up,n],[a["lower"],a["upper"],a["nodes"]]);assert n<=c["longNodes"]
                low.append(lo)
                assert all(a["history"][i]["lower"]>=a["history"][i-1]["lower"]-1e-8 and a["history"][i]["upper"]<=a["history"][i-1]["upper"]+1e-8 for i in range(1,len(a["history"])))
            def exact(s):
                _,v=stop(s);F=[v]
                def prune(a):
                    keep=[]
                    for v in a:
                        if any(np.all(x<=v) for x in keep):continue
                        keep=[x for x in keep if not np.all(v<=x)];keep.append(v)
                    return keep
                for i in allowed(s):
                    b=[charge(s,i)]
                    for z in children(s,i):b=prune([x+y for x in b for y in exact(z)])
                    F=prune(F+b)
                return F
            if l["exact"]["status"]=="exact":
                e=min(max(v) for v in exact(s0));close(e,max(l["exact"]["v"]));low=[e];exact_cases+=1
            keys=["decisionLoss","acquisitionCost","waitingCost","coverage","miss","false","terminalThreat","delay","queries","controls","units","missing","unsafe","mass"]
            def evaluate(plan):
                nonlocal policy_nodes
                out={k:np.zeros(K) for k in keys};ac=np.zeros((K,N));maxima=[0,0,0];counts=np.zeros(N);npaths=0;nn=0
                def walk(s,p):
                    nonlocal nn,npaths,policy_nodes
                    nn+=1;policy_nodes+=1;m,R,delivered=s;mass=m.sum(axis=1);t,b,q,_,cnt,_=R
                    assert p["time"]==t and p["delivered"]==delivered
                    if "a" in p:
                        a=p["a"];allowed_stop,_=stop(s);assert a in (2,allowed_stop)
                        x=m[:,1]+m[:,3];out["mass"]+=mass;out["terminalThreat"]+=x
                        out["decisionLoss"]+=m@cost[np.arange(4)%2,a];out["coverage"]+=mass*(a!=2);out["miss"]+=x*(a==0);out["false"]+=(mass-x)*(a==1)
                        maxima[0]=max(maxima[0],t);maxima[1]=max(maxima[1],c["pomdpResourceQueries"]-q);maxima[2]=max(maxima[2],c["pomdpResourceBudget"]-b);counts[:]=np.maximum(counts,cnt);npaths+=1;return
                    i=p["i"];assert i in allowed(s);a=A[i];kids=children(s,i);assert len(kids)==len(p["children"])
                    out["acquisitionCost"]+=mass*a["cost"];out["waitingCost"]+=mass*c["waitCost"]*a["delay"];out["delay"]+=mass*a["delay"]
                    if a["kind"]=="query":
                        out["queries"]+=mass;out["units"]+=mass*a["units"];out["missing"]+=kids[2][0].sum(axis=1);ac[:,a["index"]]+=mass
                    if a["kind"]=="control":out["controls"]+=mass
                    for z,v in zip(kids,p["children"]):walk(z,v)
                walk(s0,plan);out["loss"]=out["decisionLoss"]+out["acquisitionCost"]+out["waitingCost"];close(out["mass"],np.ones(K))
                return out,ac,maxima,counts,npaths,nn
            upper=[]
            for a in l["candidates"]:
                out,ac,mx,counts,paths,nn=evaluate(a["plan"]);z=a["z"]
                for key in keys+["loss"]:close(out[key],[v[key] for v in z["vertices"]]);close(w0@out[key],z["nominal"][key])
                close(ac,[v["agentCounts"] for v in z["vertices"]]);close(mx,[z["maxTime"],z["maxQueries"],z["maxUnits"]]);close(counts,z["maxCounts"]);close([paths,nn],[z["paths"],z["nodes"]])
                for k,v in enumerate(z["vertices"]):
                    if out["terminalThreat"][k]>0:close(out["miss"][k]/out["terminalThreat"][k],v["fn"])
                    if out["terminalThreat"][k]<1:close(out["false"][k]/(1-out["terminalThreat"][k]),v["fp"])
                close(max(out["loss"]),z["worst"]);upper.append(z["worst"])
                if a["name"].startswith("weight_"):close(np.dot(l["searches"][int(a["name"].split("_")[1])]["weights"],out["loss"]),l["searches"][int(a["name"].split("_")[1])]["upper"])
                if a["name"].startswith("incumbent_"):close(z["worst"],l["searches"][int(a["name"].split("_")[1])]["incumbentWorst"])
            ub=min(upper);lb=max(0,min(ub,max(low)-l["epsilon"]))
            close([lb,ub,ub-lb],[r["lowerBound"],r["upperBound"],r["optimalityGap"]])
            assert r["lowerBound"]<=r["upperBound"]+1e-8 and l["oracleLower"]>=l["perfectLower"]-1e-8
        assert row["large"]["upperBound"]<=row["small"]["upperBound"]+1e-7 and row["large"]["lowerBound"]>=row["small"]["lowerBound"]-1e-7
    assert configs>0
    return dict(configurations=configs,runs=runs,proof_nodes=proof_nodes,policy_nodes=policy_nodes,exact_cases=exact_cases,numeric_checks=checks,max_absolute_error=worst)
if __name__=="__main__":print(json.dumps(verify(sys.argv[1]),indent=2))
