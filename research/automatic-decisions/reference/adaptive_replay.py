"""E2.35 independent replay of E2.25 finite detector experiment.

No invocation of JavaScript. Reconstructs xorshift streams from documented
seeds; uses full prefix history (not circular arrays), independent TV
extremization, independent policy state and loss computation.
"""
import json, math, sys
from collections import Counter
from audit_external_report import upper, hyper

def total(a):
    s=0.
    for v in a:s+=v
    return s
def near(a,b,tol=2e-8):
    if a is None or b is None:
        assert a is b,(a,b);return
    assert math.isclose(a,b,abs_tol=tol,rel_tol=tol),(a,b)
def check_nested(a,b):
    if isinstance(a,list):
        assert len(a)==len(b)
        for x,y in zip(a,b):check_nested(x,y)
    elif isinstance(a,(float,int)) and not isinstance(a,bool):near(a,b)
    else:assert a==b,(a,b)

class RNG:
    def __init__(self,seed):self.a=seed or 1
    def __call__(self):
        a=self.a;a^=(a<<13)&0xffffffff;a^=a>>17;a^=(a<<5)&0xffffffff
        self.a=a&0xffffffff
        return self.a/2**32
def law(n,p,r):
    a=[(1-r)*math.comb(n,k)*p**k*(1-p)**(n-k) for k in range(n+1)]
    a[0]+=r*(1-p);a[-1]+=r*p;z=total(a)
    return [v/z for v in a]
def draw(p,u):
    s=0.
    for i,a in enumerate(p):
        s+=a
        if u<s:return i
    return len(p)-1
def nominal(c):
    return [[law(n,c["u"][x][g],c["rho"][g]*c["rhoScale"]) for g,n in enumerate(c["groups"])] for x in (0,1)]
def reference(c,seed):
    rng=RNG(seed);q=nominal(c)
    return [[[draw(p,rng()) for p in row] for _ in range(c["window"])] for row in q]
def stream(c,shift,seed):
    rng=RNG(seed);q=nominal(c);start=math.floor(c["steps"]*c["changeAt"])
    for t in range(c["steps"]):
        x=int(rng()<c["prior"]);a=shift if t>=start else 0
        if c["detectorStress"]=="gradual":a*=min(1,(t-start+1)/max(1,(c["steps"]-start)//2)) if a else 0
        if c["detectorStress"]=="recurrent" and t>=start+(c["steps"]-start)//2:a=0
        full=[];ix=[]
        for g,n in enumerate(c["groups"]):
            p=q[x][g]
            if x==1 and g==0 and a>0:
                u=c["u"][1][0];r=c["rho"][0]*c["rhoScale"]
                if c["detectorStress"]=="variance":r=(1-a)*r+a*(0 if r>.5 else 1)
                else:u=(1-a)*u+a*.45
                p=law(n,u,r)
            j=draw(p,rng());full.append(j)
            delivered=[i for i in range(n) if rng()<1-c["drop"]]
            m=len(delivered);k=sum(i<j for i in delivered);ix.append(m*(m+1)//2+k)
        yield dict(x=x,full=full,ix=ix,time=t)

class Bank:
    def __init__(self,n,ref,c):
        self.n=n;self.c=c;self.K=n+1;self.N=len(ref);self.ref=Counter(ref)
        self.p=[self.ref[j]/self.N for j in range(self.K)]
        self.mu=total(p*j/n for j,p in enumerate(self.p));self.count=self.N;self.total=total(j/n for j in ref)
        self.cu=self.cd=self.pu=self.pd=0.;self.hist=[];self.prefix=[0.]
        self.run=[1.]+[0.]*c["detectorRunCap"]
        for j in ref:self.add(j);self.bayes(j,already_added=True)
    def add(self,j):
        self.hist.append(j);self.prefix.append(self.prefix[-1]+j/self.n)
    def bayes(self,j,already_added=False):
        cap=self.c["detectorRunCap"];hazard=self.c["detectorHazard"]
        h=self.hist[:-1] if already_added else self.hist
        nxt=[0.]*(cap+1);counts=Counter()
        for r in range(min(len(h),cap)+1):
            if r:counts[h[-r]]+=1
            q=1 if r==cap else hazard;w=self.run[r]
            nxt[1]+=w*q/self.K
            if r==0:nxt[1]+=w*(1-q)/self.K
            elif r<cap:nxt[r+1]+=w*(1-q)*(counts[j]+1)/(r+self.K)
        z=total(nxt);self.run=[v/z for v in nxt]
        return total(self.run[1:min(3,cap)+1])
    def push(self,j):
        y=j/self.n;s=self.c["detectorSlack"]
        self.cu=max(0,self.cu+y-self.mu-s);self.cd=max(0,self.cd+self.mu-y-s)
        self.count+=1;self.total+=y;avg=self.total/self.count
        self.pu=max(0,self.pu+y-avg-s);self.pd=max(0,self.pd+avg-y-s)
        bo=self.bayes(j);self.add(j)
        w=self.c["shortWindow"];length=min(len(self.hist),self.c["window"]);size=w;ad=0.
        def suffix(k):return self.prefix[-1]-self.prefix[-1-k]
        while size<=length-w:
            l=length-size
            a=(suffix(length)-suffix(size))/l;b=suffix(size)/size
            ad=max(ad,abs(a-b)/math.sqrt(1/l+1/size));size*=2
        counts=Counter(self.hist[-w:]);mmd=total((counts[i]/w-self.p[i])**2 for i in range(self.K))/(1/self.N+1/w)
        return [max(self.cu,self.cd),max(self.pu,self.pd),ad,bo,mmd]
def bank(c,ref):
    return [[Bank(n,[a[g] for a in row],c) for g,n in enumerate(c["groups"])] for row in ref]
def feed(b,v):
    return [d.push(j) for d,j in zip(b[v["x"]],v["full"])]
def maxima(c,ref,seed):
    b=bank(c,ref);out=[0.]*5
    for v in stream(c,0,seed):
        if v["time"]>=c["steps"]-max(1,c["delay"]):break
        for a in feed(b,v):out=[max(x,y) for x,y in zip(a,out)]
    return out

def radius(n,N,B,alpha):
    return min(2,math.sqrt(2*math.log((2**(n+1)-2)*2*B/alpha)/N))
def row_bounds(n,p,r):
    h=[[hyper(n,m,k,j) for j in range(n+1)] for m in range(n+1) for k in range(m+1)]
    return [max(0,1-upper([1-v for v in a],p,r)) for a in h],[upper(a,p,r) for a in h]
def fixed(c,ref):
    B=len(c["groups"]);lo=[[],[]];hi=[[],[]]
    for x in (0,1):
        for g,n in enumerate(c["groups"]):
            counts=Counter(v[g] for v in ref[x]);p=[counts[j]/len(ref[x]) for j in range(n+1)]
            a,b=row_bounds(n,p,radius(n,len(ref[x]),B,c["alpha"]));lo[x].append(a);hi[x].append(b)
    return lo,hi
def calibrate(c,history,t):
    B=len(c["groups"]);lo=[[],[]];hi=[[],[]];selected=[[],[]];radii=[[],[]];biases=[[],[]];feasible=True
    alpha=c["alpha"]/(2*max(1,c["steps"]+c["window"]+1)*c["window"]*5)
    for x in (0,1):
        for g,n in enumerate(c["groups"]):
            h=history[x];best=None;choice=None
            counts=Counter();ages=0
            for N,v in enumerate(reversed(h[-c["window"]:]),1):
                counts[v["full"][g]]+=1;ages+=max(0,t-v["time"])
                if N<c["adaptiveMinN"]:continue
                bias=min(2,2*c["adaptiveDriftTV"]*ages/N);r=min(2,radius(n,N,B,alpha)+bias)
                q=(N,r,bias,[counts[j]/N for j in range(n+1)])
                if best is None or r<best[1]-1e-12:best=q
                if choice is None and r<=c["adaptiveTargetRadius"]:choice=q
            if choice is None:feasible=False
            z=choice or best
            if z is None:
                N,r,bias,p=0,2,None,[1/(n+1)]*(n+1)
            else:N,r,bias,p=z
            a,b=row_bounds(n,p,r);lo[x].append(a);hi[x].append(b)
            selected[x].append(N);radii[x].append(r);biases[x].append(bias)
    return (lo,hi),dict(t=t,selected=selected,feasible=feasible,radii=radii,driftBias=biases)
def decide(c,model,ix):
    lo,hi=model;p=c["prior"]
    def prod(x,a):return math.prod(a[x][g][j] for g,j in enumerate(ix))*(p if x else 1-p)
    a,b,d,e=prod(0,lo),prod(0,hi),prod(1,lo),prod(1,hi)
    l,h=(0,1) if b==e==0 else (1,1) if b==0 else (0,0) if e==0 else (d/(d+b),e/(e+a))
    theta=c["f"]/(c["b"]+c["f"]-c["d"])
    return 0 if h<theta and c["b"]*h<=c["c"] else 1 if l>theta and c["f"]+(c["d"]-c["f"])*l<=c["c"] else 2
def loss(c,a,x):
    return c["c"] if a==2 else c["b"]*x if a==0 else c["d"] if x else c["f"]
def state():
    return dict(alarm=None,feature=None,phase="nominal",history=[[],[]],fitAt=None,gateAt=None,gate=[],gateLower=None,updates=[],model=None)
def audit(c,r):
    ref=reference(c,r["seed"]);assert ref==r["reference"]
    null=[maxima(c,ref,s) for s in r["nullSeeds"]];check_nested(null,r["nullRuns"])
    rank=math.ceil((len(null)+1)*(1-c["alarmAlpha"]))
    thresholds=[sorted(a[k] for a in null)[rank-1] if rank<=len(null) else None for k in range(5)]
    check_nested(thresholds,[v["threshold"] for v in r["thresholds"]])
    # Threshold crossings may be discontinuous at exact ties. Use the
    # published thresholds after independently verifying their values.
    thresholds=[v["threshold"] for v in r["thresholds"]]
    b=bank(c,ref);base=fixed(c,ref);states=[state() for _ in range(5)]
    data=list(stream(c,r["unit"]["shift"],r["testSeed"]));delay=max(1,c["delay"]);N=len(data);observed=[0.]*5
    metrics=[[0.,0.,0.,0.,0.] for _ in range(6)]
    for t,v in enumerate(data):
        if t>=delay:
            u=data[t-delay];scores=feed(b,u)
            for a in scores:observed=[max(x,y) for x,y in zip(observed,a)]
            for k,s in enumerate(states):
                hit=next((g for g,a in enumerate(scores) if thresholds[k] is not None and a[k]>thresholds[k]),None)
                if s["alarm"] is None and hit is not None:
                    s.update(alarm=t,feature=dict(x=u["x"],group=hit+1),phase="collect")
                if s["alarm"] is None or u["time"]<=s["alarm"]:continue
                if s["phase"]=="collect":
                    h=s["history"][u["x"]];h.append(u)
                    if len(h)>c["window"]:h.pop(0)
                elif s["phase"]=="gate" and u["time"]>s["fitAt"]:
                    s["gate"].append(c["c"]-loss(c,decide(c,s["model"],u["ix"]),u["x"]))
                    if len(s["gate"])==c["detectorGateN"]:
                        z=total(s["gate"])/len(s["gate"])-max(c[k] for k in ("b","f","d","c"))*math.sqrt(math.log(10/c["alpha"])/(2*len(s["gate"])))
                        s.update(gateLower=z,gateAt=t,phase="admitted" if z>=c["detectorMinGain"] else "rejected")
        if t%c["updateEvery"]==0:
            for s in states:
                if s["phase"]!="collect":continue
                model,z=calibrate(c,s["history"],t);s["updates"].append(z)
                if z["feasible"]:s.update(model=model,fitAt=t,phase="gate")
        a=decide(c,base,v["ix"]);actions=[a]+[a if s["alarm"] is None else decide(c,s["model"],v["ix"]) if s["phase"]=="admitted" else 2 for s in states]
        event=r["events"][t]
        assert event["t"]==t and event["ix"]==v["ix"] and event["x"]==v["x"]
        assert event["actions"]==actions,(t,event["actions"],actions)
        assert event["alarms"]==[s["alarm"] for s in states] and event["phases"]==[s["phase"] for s in states],(t,event,[(s["alarm"],s["phase"]) for s in states])
        assert event["released"]==max(0,t-delay+1)
        for k,a in enumerate(actions):
            z=metrics[k];z[0]+=loss(c,a,v["x"]);z[1]+=a!=2;z[2]+=a==0 and v["x"]==1;z[3]+=a==1 and v["x"]==0
            z[4]+=k>0 and states[k-1]["alarm"] is not None and states[k-1]["phase"]!="admitted"
    check_nested(observed,r["maxima"])
    for s,w in zip(states,r["detectors"]):
        for k in ("alarm","feature","phase","fitAt","gateAt"):assert s[k]==w[k],(k,s[k],w[k])
        for k in ("gate","gateLower"):check_nested(s[k],w[k])
        assert len(s["updates"])==len(w["updates"])
        for a,b in zip(s["updates"],w["updates"]):
            for k in ("t","selected","feasible","radii","driftBias"):check_nested(a[k],b[k])
    for z,w in zip(metrics,r["summary"]):
        for j,k in enumerate(("loss","coverage","miss","false","withdrawn")):near(z[j]/N,w[k])
    return dict(events=N,nullRuns=len(null),nullScores=5*len(null),actions=6*N,updates=sum(len(s["updates"]) for s in states),admitted=sum(s["phase"]=="admitted" for s in states))

if __name__=="__main__":
    n=0;tot=Counter()
    for line in open(sys.argv[1],encoding="utf-8"):
        v=json.loads(line);n+=1
        for r in v["records"]:tot.update(audit(v["c"],r))
    result=dict(configurations=n,**tot)
    print("E2.35_ADAPTIVE "+json.dumps(result))
    if len(sys.argv)>2:
        with open(sys.argv[2],"x",encoding="utf-8") as f:json.dump(result,f)
