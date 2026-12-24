"""Independent exact nominal L1 enumeration, block/interval audit and paired summary."""
import itertools,json,math,statistics,sys

KEYS=("coverage","loss","miss","false")
def near(a,b,tol=2e-8):
    assert math.isclose(a,b,abs_tol=tol,rel_tol=tol),(a,b)

def comb(n,k):return math.comb(n,k) if 0<=k<=n else 0
def binom(n,k,p):return comb(n,k)*p**k*(1-p)**(n-k)
def upper(h,p,radius):
    # Move mass from the lower tail of h to an atom attaining max(h).
    maximum=max(h);remaining=radius/2;value=math.fsum(a*b for a,b in zip(h,p))
    for k in sorted(range(len(h)),key=lambda i:h[i]):
        if remaining<=0 or h[k]==maximum:break
        take=min(remaining,p[k]);value+=take*(maximum-h[k]);remaining-=take
    return min(1,max(0,value))

def reference(c,counts):
    B=len(c["groups"]);shapes=[];q=[[],[]];lo=[[],[]];hi=[[],[]]
    for g,n in enumerate(c["groups"]):
        pairs=[(m,k) for m in range(n+1) for k in range(m+1)];shapes.append(len(pairs))
        H=[[comb(j,k)*comb(n-j,m-k)/comb(n,m) for j in range(n+1)] for m,k in pairs]
        R=min(2,math.sqrt(2/c["m"]*math.log((2**(n+1)-2)*2*B/c["alpha"])))
        for x in range(2):
            u=c["u"][x][g];r=c["rho"][g]*c["rhoScale"]
            law=[(1-r)*binom(n,j,u) for j in range(n+1)];law[0]+=r*(1-u);law[-1]+=r*u
            hat=[v/c["m"] for v in counts[x][g]]
            q[x].append([binom(n,m,1-c["drop"])*math.fsum(a*b for a,b in zip(h,law)) for h,(m,k) in zip(H,pairs)])
            lo[x].append([1-upper([1-v for v in h],hat,R) for h in H])
            hi[x].append([upper(h,hat,R) for h in H])
    prior=c["prior"];theta=c["f"]/(c["b"]+c["f"]-c["d"]);v=[0.]*4;mass=0.
    for ix in itertools.product(*(range(s) for s in shapes)):
        def product(law,x):return math.prod(law[x][g][j] for g,j in enumerate(ix))
        a,b=prior*product(lo,1),(1-prior)*product(hi,0);d,e=prior*product(hi,1),(1-prior)*product(lo,0)
        if b==0 and d==0:l,h=0,1
        elif b==0:l,h=1,1
        elif d==0:l,h=0,0
        else:l,h=a/(a+b),d/(d+e)
        action=0 if h<theta and c["b"]*h<=c["c"] else 1 if l>theta and c["f"]+(c["d"]-c["f"])*l<=c["c"] else 2
        p0=(1-prior)*product(q,0);p1=prior*product(q,1);mass+=p0+p1
        v[0]+=(p0+p1)*(action!=2);v[1]+=(c["b"]*p1 if action==0 else c["f"]*p0+c["d"]*p1 if action==1 else c["c"]*(p0+p1));v[2]+=p1*(action==0);v[3]+=p0*(action==1)
    near(mass,1)
    return v

def divergence(p,q):
    if (p>0 and q==0) or (p<1 and q==1):return math.inf
    return (p*math.log(p/q) if p else 0)+((1-p)*math.log((1-p)/(1-q)) if p<1 else 0)
def intervals(m,v,n,C,a):
    h=C*math.sqrt(math.log(2/a)/(2*n));e=math.sqrt(2*v*math.log(4/a)/n)+7*C*math.log(4/a)/(3*(n-1))
    p=min(1,max(0,m/C));target=math.log(2/a)/n
    l,r=0.,p
    for _ in range(75):
        mid=(l+r)/2
        if divergence(p,mid)>target:l=mid
        else:r=mid
    low=l;l,r=p,1.
    for _ in range(75):
        mid=(l+r)/2
        if divergence(p,mid)>target:r=mid
        else:l=mid
    def phys(lo,hi):
        lo=max(0,lo);hi=min(1,hi);return (lo,hi) if lo<=hi else (0,1)
    result=dict(hoeffding=phys(m-h,m+h),bernstein=phys(m-e,m+e),chernoff=phys(C*low,C*r))
    result["combined"]=phys(max(a[0] for a in result.values()),min(a[1] for a in result.values()))
    return result

def audit(c,r):
    truth=reference(c,r["counts"]);L=max(c[k] for k in ("b","f","d","c"));alpha=c["mcAlpha"]/(c["reps"]*4*4*3);near(alpha,r["alphaPerInterval"])
    seeds=[r["calSeed"],*r["seeds"]];K=c["workParticles"];B=len(c["groups"]);work=(c["mcN"]//K)*K*B
    for pilot in r["pilots"]:
        assert len(pilot["candidates"])==6
        seeds.extend(v["seed"] for v in pilot["candidates"])
        assert pilot["groupDraws"]==6*c["workPilotBlocks"]*K*B
        p=[v for v in pilot["candidates"] if v["score"]>0]
        selected=min(p,key=lambda v:v["score"]) if p else pilot["candidates"][0]
        assert selected["plan"]==pilot["selected"] and pilot["noSignal"]==(not p)
    assert len(set(seeds))==len(seeds)
    for k,row in enumerate(r["summary"]):
        n=row["N"];C=row["weightBound"];blocks=row["blockValues"]
        assert n==len(blocks) and row["totalGroupDraws"]==work and row["groupDraws"]+row["pilotGroupDraws"]==work
        assert row["groupDraws"]==n*K*B
        assert row["pilotBlocks"]==(0 if k<2 else 6*c["workPilotBlocks"])
        for j,key in enumerate(KEYS):
            s=[v[j] for v in blocks];assert min(s)>=0 and max(s)<=C+1e-8
            mean=statistics.mean(s);var=statistics.variance(s);scale=L if key=="loss" else 1
            near(row[key],mean*scale);near(row[key+"SE"],math.sqrt(var/n)*scale);near(row[key+"WorkVariance"],var*scale**2/n*work)
            near(row["exact"+key[0].upper()+key[1:]],truth[j]);near(row[key+"SquaredError"],(mean*scale-truth[j])**2)
            for name,bounds in intervals(mean,var,n,C,alpha).items():
                for x,y in zip(row["intervals"][key][name],bounds):near(x,y*scale)
            near(row[key+"Low"],row["intervals"][key]["combined"][0]);near(row[key+"High"],row["intervals"][key]["combined"][1])
    return truth

if __name__=="__main__":
    n=0;cases=set();groups={};by={};miss=0;false=0;work=0;no_signal=[0,0]
    for line in open(sys.argv[1],encoding="utf-8"):
        v=json.loads(line);c=v["c"];r=v["result"];truth=audit(c,r);cases.add(v["i"]);n+=1
        miss+=truth[2]>0;false+=truth[3]>0
        for i,p in enumerate(r["pilots"]):no_signal[i]+=p["noSignal"]
        for k,row in enumerate(r["summary"]):
            work+=row["totalGroupDraws"]
            for j,metric in enumerate(KEYS):
                z=groups.setdefault((k,metric),dict(n=0,se2=0.,error2=0.,width=0.,covered=0,zero=0,exactPositive=0))
                z["n"]+=1;z["se2"]+=row[metric+"SE"]**2;z["error2"]+=row[metric+"SquaredError"];z["width"]+=row[metric+"High"]-row[metric+"Low"];z["covered"]+=row[metric+"Low"]-1e-10<=truth[j]<=row[metric+"High"]+1e-10;z["zero"]+=row[metric]==0 and truth[j]>0;z["exactPositive"]+=truth[j]>0
            key=str(c["prior"]);z=by.setdefault((key,k),dict(n=0,missMSE=0.,falseMSE=0.,ms=0.));z["n"]+=1;z["missMSE"]+=row["missSquaredError"];z["falseMSE"]+=row["falseSquaredError"];z["ms"]+=row["ms"]
    for z in groups.values():
        for k in ("se2","error2","width"):z[k]/=z["n"]
    for z in by.values():
        for k in ("missMSE","falseMSE","ms"):z[k]/=z["n"]
    print("E2.30_INDEPENDENT "+json.dumps(dict(configurations=len(cases),calibrations=n,methodRuns=4*n,groupDraws=work,positiveMiss=miss,positiveFalse=false,noSignal=no_signal,metrics={str(k)+":"+m:z for (k,m),z in groups.items()},byPrior={p+":"+str(k):z for (p,k),z in by.items()})))
