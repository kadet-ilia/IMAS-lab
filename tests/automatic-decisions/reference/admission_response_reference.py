"""Independent replay of initial-epoch dependence tests and response events.
Uses a tuple-key histogram, wealth recursion and decimal-free float arithmetic.
No external packages and no reproduction of the random generator.
"""
import json
import math
import sys
from collections import Counter, deque
from itertools import combinations

def logadd(a,b):
    if a == -math.inf:return b
    if b == -math.inf:return a
    return max(a,b)+math.log1p(math.exp(-abs(a-b)))

def decode(i,shape):
    z=[]
    for n in reversed(shape):
        i,k=divmod(i,n)
        z.append(k)
    assert i==0
    return tuple(reversed(z))

class Wealth:
    def __init__(self,H,k,alpha):
        self.H=H;self.n=0;self.z=[-math.inf]*k
        self.limit=-math.log(alpha)
        self.e=0.;self.first=None;self.score=0.
    def step(self,factors,t):
        self.n+=1
        assert self.n<=self.H and all(v>0 for v in factors)
        self.z=[logadd(a,0.)+math.log(b) for a,b in zip(self.z,factors)]
        v=-math.inf
        for z in self.z:v=logadd(v,z)
        self.e=logadd(math.log(self.H-self.n) if self.n<self.H else -math.inf,
                      v-math.log(len(self.z)))-math.log(self.H)
        self.score=max(self.score,self.e/self.limit)
        if self.e>=self.limit and self.first is None:self.first=t

def replay(r):
    c=r["appliedModel"];H=c["steps"];B=len(c["groups"]);a=r["guardAlpha"]/8
    obs_shape=[(n+1)*(n+2)//2 for n in c["groups"]]
    full=c["admissionDependence"]=="full"
    shape=[n+1 for n in c["groups"]] if full else obs_shape
    sw={(x,g):Wealth(H,1,a/(2*B)) for x in range(2) for g in range(B)}
    pa={(x,i,j):Wealth(H,10,a/(B*(B-1))) for x in range(2) for i,j in combinations(range(B),2)}
    pending=[None,None];history=[deque(),deque()];counts=[Counter(),Counter()]
    first=[None,None];feature=[None,None]
    epoch=1
    end=next((v["t"] for v in r["alarms"] if v["epoch"]==epoch),H-1)
    start=r["attempts"][0]["at"]
    for row in r["events"]:
        if row["t"]<start or not row["audited"] or row["reveal"]>end:continue
        x=row["x"];t=row["reveal"]
        v=tuple(row["full"]) if full else decode(row["i"],obs_shape)
        if pending[x] is None:pending[x]=v;continue
        u=pending[x];pending[x]=None
        for i,j in combinations(range(B),2):
            z=(u[i]-v[i])*(u[j]-v[j])
            if not z:continue
            sign=1 if z>0 else -1
            q=pa[x,i,j]
            q.step([1+d*sign*b for b in [.1,.25,.5,.75,.9] for d in [1,-1]],t)
            if q.first is not None and first[0] is None:first[0]=t;feature[0]=f"x{x}:concordance{i}_{j}"
        p=(counts[x][u]+.5)*(counts[x][v]+.5)
        for g in range(B):
            u1=u[:g]+v[g:g+1]+u[g+1:];v1=v[:g]+u[g:g+1]+v[g+1:]
            q=(counts[x][u1]+.5)*(counts[x][v1]+.5)
            f=.1+1.8*p/(p+q)
            assert abs(f+.1+1.8*q/(p+q)-2)<1e-14
            m=sw[x,g];m.step([f],t)
            if m.first is not None and first[1] is None:first[1]=t;feature[1]=f"x{x}:joint_swap{g}"
        for z in (u,v):history[x].append(z);counts[x][z]+=1
        while len(history[x])>128:counts[x][history[x].popleft()]-=1
    return pa,sw,first,feature,shape

def verify(data):
    numeric=0;maxerr=0.;events=0;tests=0;paired_runs=0;limited_events=0
    def close(a,b,tol=1e-8):
        nonlocal numeric,maxerr
        e=abs(a-b);numeric+=1;maxerr=max(maxerr,e);assert e<=tol,(a,b,e)
    matched={}
    for r in data:
        c=r["appliedModel"];H=c["steps"];mode=c["admissionResponse"]
        key=(r["i"],r["unit"]["shift"])
        signatures=[(v["x"],v["i"],v["audited"],v["reveal"]) for v in r["events"]]
        if key in matched:assert matched[key]==signatures
        else:matched[key]=signatures
        assert len(signatures)==H
        close(r["guardAlpha"],c["alarmAlpha"]/c["admissionAttempts"])
        close(r["epochAlpha"],c["alpha"]/c["admissionAttempts"])
        attempts={v["epoch"]:v for v in r["attempts"]};assert len(attempts)<=c["admissionAttempts"]
        warns={v["epoch"]:v["t"] for v in r["diagnostics"]}
        assert len(warns)==len(r["diagnostics"])
        if mode=="tiered":assert all(v["feature"].endswith(":absolute_error_cap") for v in r["alarms"])
        first=r["alarms"][0]["t"] if r["alarms"] else None
        d0=attempts[1]["validation"]["selected"]
        A=[[[0]*3 for x in range(2)] for j in range(3)]
        lost=[0]*3;limited=0;revoked=0
        costs=[[0,c["f"],c["c"]],[c["b"],c["d"],c["c"]]]
        for t,v in enumerate(r["events"]):
            events+=1;assert t==v["t"]
            x,i=v["x"],v["i"];a0=d0["actions"][i] if d0 else 2
            a1=2 if first is not None and t>=first else a0
            active=v["phase"]=="active"
            limited_now=active and mode=="tiered" and v["epoch"] in warns and warns[v["epoch"]]<=t
            a2=attempts[v["epoch"]]["validation"]["selected"]["actions"][i] if active else 2
            if limited_now and a2==0:a2=2
            assert v["actions"]==[a0,a1,a2] and v["limited"]==limited_now
            assert v["certificateStatus"]==("nominal" if active and not limited_now else "withdrawn")
            if limited_now:assert a2!=0
            limited+=limited_now;revoked+=not active
            for j,a in enumerate((a0,a1,a2)):A[j][x][a]+=1;lost[j]+=costs[x][a]
        limited_events+=limited
        for j,z in enumerate(r["summary"]):
            h=A[j];close(z["coverage"],1-(h[0][2]+h[1][2])/H);close(z["loss"],lost[j]/H)
            if sum(h[1]):close(z["fn"],h[1][0]/sum(h[1]))
            if sum(h[0]):close(z["fp"],h[0][1]/sum(h[0]))
        close(r["summary"][2]["limited"],limited/H);close(r["summary"][2]["revoked"],revoked/H)
        for g in r["guardEvidence"]:
            extra=mode!="legacy" and g["epoch"]==1 and len(c["groups"])>1
            close(g["capAlpha"],r["guardAlpha"]/4)
            close(g["featureAlpha"],r["guardAlpha"]/(4 if extra else 2))
            if not extra:
                assert g["swap"] is None and g["paired"] is None
                continue
            pa,sw,firsts,features,shape=replay(r);paired_runs+=1
            assert g["swap"]["shape"]==shape
            for k,(summary,monitors,keyfields) in enumerate([(g["paired"],pa,("x","i","j")),(g["swap"],sw,("x","g"))]):
                assert summary["alarm"]==firsts[k] and summary["feature"]==features[k]
                close(summary["score"],max(m.score for m in monitors.values()))
                assert len(summary["tests"])==len(monitors)
                for v in summary["tests"]:
                    q=monitors[tuple(v[z] for z in keyfields)]
                    assert q.n==v["n"] and q.first==v["first"]
                    close(q.e,v["logE"]);tests+=1
    assert len(data)==80 and len(matched)==24
    return {"runs":len(data),"matched_inputs":len(matched),"events":events,"dependence_replays":paired_runs,
            "individual_e_processes":tests,"limited_events":limited_events,"numeric_checks":numeric,"max_absolute_error":maxerr,
            "scope":"Independent initial dependence tests, matching, decision-state replay and outcome metrics; not a replay of every marginal/risk detector or an operational safety certificate."}

if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:print(json.dumps(verify(json.load(f)),indent=2))
