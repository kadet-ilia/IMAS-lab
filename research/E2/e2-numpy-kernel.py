"""Chunked vectorized enumeration of the independent grouped nominal model.

Input contains JS-generated calibration and group tables. No stochastic
sampling in Python; this is an accelerated hybrid, not an independent
reference. Boundary-sensitive policies fall back to the original JS kernel.
"""
import json
import math
import os
import sys
import time
import numpy as np
import psutil

PROCESS = psutil.Process()
def memory():
    m = PROCESS.memory_info()
    if sys.platform == "win32":
        peak = m.peak_wset
    else:
        import resource
        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        if sys.platform != "darwin":
            peak *= 1024
    return dict(pythonRssBytes=m.rss, pythonPeakRssBytes=peak)

def calculate(v):
    c=v["config"];B=len(c["groups"]);shape=tuple(v["shape"]);N=math.prod(shape)
    if N>300000 or N<1 or c["stress"]!="none":
        raise ValueError("Unsupported nominal enumeration")
    p=c["prior"];b=c["b"];f=c["f"];d=c["d"];e=c["c"];theta=f/(b+f-d)
    def array(key):
        return [[np.asarray(a,dtype=np.float64) for a in row] for row in v[key]]
    low,high,law,nom=(array(k) for k in ("low","high","law","nom"))
    with np.errstate(divide="ignore"):
        low=[[np.log(a) for a in row] for row in low]
        high=[[np.log(a) for a in row] for row in high]
    first=[[np.zeros(n) for n in shape] for _ in range(2)]
    out=dict.fromkeys(("mass","coverage","loss","miss","false","posteriorMass","width","violation","nomCoverage","nomLoss"),0.)
    # Conservative numerical guard near all strict decision surfaces, not
    # a formal interval arithmetic proof. JS decides ambiguous cases.
    ambiguous=0;chunk=min(v.get("chunk",16384),65536)
    guard=1e-11
    for start in range(0,N,chunk):
        ids=np.arange(start,min(start+chunk,N),dtype=np.int64)
        ix=np.unravel_index(ids,shape);n=len(ids)
        def logs(t,x):
            z=np.zeros(n)
            for g in range(B):
                z+=t[x][g][ix[g]]
            return z+(math.log(p) if x else math.log1p(-p))
        l0,l1,h0,h1=logs(low,0),logs(low,1),logs(high,0),logs(high,1)
        def posterior(a,z,fallback):
            with np.errstate(invalid="ignore",over="ignore"):
                v=1/(1+np.exp(np.clip(z-a,-700,700)))
            v=np.where(np.isneginf(a),0,v)
            v=np.where(np.isneginf(z),1,v)
            return np.where(np.isneginf(a)&np.isneginf(z),fallback,v)
        lo=posterior(l1,h0,0);hi=posterior(h1,l0,1)
        both=np.isneginf(h0)&np.isneginf(h1)
        lo=np.where(both,0,np.where(np.isneginf(h0),1,np.where(np.isneginf(h1),0,lo)))
        hi=np.where(both,1,np.where(np.isneginf(h0),1,np.where(np.isneginf(h1),0,hi)))
        if np.any(lo>hi+1e-12):
            raise ValueError("Inverted posterior interval")
        w0=b*hi;w1=f+(d-f)*lo
        # Boundary checks are relevant only when the corresponding preference
        # may be active. All-structural-zero/one cases still use JS if near.
        near=((abs(hi-theta)<=guard)|(abs(lo-theta)<=guard)|
              ((hi<theta)&(abs(w0-e)<=guard*max(1,b,e)))|
              ((lo>theta)&(abs(w1-e)<=guard*max(1,f,e))))
        ambiguous+=int(np.sum(near))
        a=np.where((hi<theta)&(w0<=e),0,np.where((lo>theta)&(w1<=e),1,2))
        def prod(t,x):
            z=np.ones(n)
            for g in range(B):z*=t[x][g][ix[g]]
            return z
        z0=(1-p)*prod(law,0);z1=p*prod(law,1);z=z0+z1
        v0=(1-p)*prod(nom,0);v1=p*prod(nom,1)
        L0=np.where(a==0,0,np.where(a==1,f,e))
        L1=np.where(a==0,b,np.where(a==1,d,e))
        L=z0*L0+z1*L1
        q=np.divide(z1,z,out=np.zeros(n),where=z>0)
        # Exact boundary fallback for other discontinuous diagnostics as well.
        # Structural posterior equality is common (e.g. zero delivery), and
        # is stable when clearly within the explicit 1e-12 band.
        near_diag=((z>0)&((abs(q-(lo-1e-12))<=1e-14)|(abs(q-(hi+1e-12))<=1e-14)))
        risk=np.divide(L,z,out=np.zeros(n),where=z>0)
        near_diag|=(z>0)&(a!=2)&(abs(risk-(e+1e-12))<=1e-14*max(1,b,f,e))
        ambiguous+=int(np.sum(near_diag))
        aut=a!=2
        for key,val in (("mass",z),("coverage",z*aut),("loss",L),("miss",z1*(a==0)),("false",z0*(a==1)),("posteriorMass",z*((z>0)&(q>=lo-1e-12)&(q<=hi+1e-12))),("width",z*(hi-lo)),("violation",z*(aut&(z>0)&(risk>e+1e-12))),("nomCoverage",(v0+v1)*aut),("nomLoss",v0*L0+v1*L1)):
            out[key]+=float(np.sum(val,dtype=np.float64))
        if c["family"]=="l1":
            # Prefix/suffix products are zero-safe and O(B) per observation.
            for x in range(2):
                prefix=[np.ones(n)]
                for g in range(B):prefix.append(prefix[-1]*nom[x][g][ix[g]])
                suffix=np.ones(n)
                for g in range(B-1,-1,-1):
                    first[x][g]+=np.bincount(ix[g][aut],weights=(prefix[g]*suffix)[aut],minlength=shape[g])
                    suffix*=nom[x][g][ix[g]]
    if abs(out["mass"]-1)>1e-8:raise ValueError("Normalization error")
    return dict(metrics=out,first=[[a.tolist() for a in row] for row in first],ambiguous=ambiguous,observations=N)

def main():
    if len(sys.argv)>1 and sys.argv[1]=="--version":
        print(json.dumps(dict(python=sys.version.split()[0],numpy=np.__version__,psutil=psutil.__version__)))
        return
    for line in sys.stdin:
        try:
            v=json.loads(line);start=time.perf_counter();cpu=time.process_time();result=calculate(v)
            print(json.dumps(dict(result=result,profile=dict(**memory(),pythonPid=os.getpid(),pythonWallMs=(time.perf_counter()-start)*1000,pythonCpuMs=(time.process_time()-cpu)*1000)),allow_nan=False),flush=True)
        except Exception as e:
            print(json.dumps(dict(error=str(e))),flush=True)
if __name__=="__main__":
    main()
