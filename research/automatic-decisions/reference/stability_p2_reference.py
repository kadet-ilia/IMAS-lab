"""Independent replay of P2 with closed-form moments, scalar recurrence and paired statistics."""
import json
import math
import sys
import statistics
import numpy as np

def near(a,b):
    assert math.isclose(a,b,rel_tol=1e-9,abs_tol=1e-10),(a,b)

def error(q,p):
    return sum((x-y)**2 for a,b in zip(q,p) for x,y in zip(a,b))

def verify(d):
    c=d["config"]; q=d["target"]; init=d["initial"]; k=c["gain"]; h=c["compareGain"]
    v0=error(init,q); var=sum(1-sum(x*x for x in b) for b in q)/c["noiseBatch"]
    s=d["stochastic"]; near(var,s["variance"])
    for row in s["rows"]:
        t=row["t"]
        for gain,key in [(k,"theory"),(h,"compareTheory")]:
            a=(1-gain)**2
            value=a**t*v0+(gain**2*var*sum(a**j for j in range(t)))
            near(row[key],value)
        a=[rep[t]["V"] for rep in s["raw"]]; b=[rep[t]["compareV"] for rep in s["raw"]]
        diff=[x-y for x,y in zip(a,b)]
        near(row["mean"],statistics.mean(a));near(row["compareMean"],statistics.mean(b))
        near(row["difference"],statistics.mean(diff));near(row["pairedSE"],statistics.stdev(diff)/math.sqrt(c["reps"]))
        width=2*s["range"]*math.sqrt(math.log(2*(c["steps"]+1)/c["alpha"])/(2*c["reps"]))
        near(row["low"],max(-s["range"],row["difference"]-width));near(row["high"],min(s["range"],row["difference"]+width))
    for states,gain in [(s["first"]["states"],k),(s["first"]["compareStates"],h)]:
        for t,counts in enumerate(s["first"]["counts"]):
            for i,block in enumerate(counts):
                assert sum(block)==c["noiseBatch"]
                for j,count in enumerate(block):
                    near(states[t+1][i][j],(1-gain)*states[t][i][j]+gain*count/c["noiseBatch"])
    lag=c["delay"]; g=c["linearGain"]; history=d["delay"]["initialHistory"][:]
    near(d["delay"]["certificate"]["critical"],2*math.sin(math.pi/(4*lag+2)))
    # Independent polynomial roots, not another application of the threshold.
    for row in d["delay"]["map"]:
        lag0=row["delay"]
        for cell in row["cells"]:
            gain=cell["gain"]
            if cell["status"] in ("near_boundary_unclassified","stable_not_asymptotic"):
                continue
            coeff=[1.,-1.]+[0.]*lag0
            coeff[-1]+=gain
            rho=max(abs(np.roots(coeff)))
            assert (rho<1 if cell["status"]=="asymptotic" else rho>1),(lag0,gain,rho)
    for row in d["delay"]["rows"]:
        near(row["e"],history[-1]);near(row["V"],sum(x*x for x in history))
        history=history[1:]+[history[-1]-g*history[0]]
    for row in d["switching"]["rows"]:
        t=row["t"]; a=1-c["switchGain"]; b=1-c["switchGain2"]
        near(row["e"],a**((t+1)//2)*b**(t//2))
    w=d["iss"]["W"]
    for row in d["iss"]["rows"]:
        t=row["t"]; near(row["bound"],(1-k)**t*math.sqrt(v0)+k*w*sum((1-k)**j for j in range(t)))
        assert row["norm"]<=row["bound"]+1e-9
    for row in d["certificate"]["rows"]:
        assert row["certifiedMass"]<=row["actualCoverage"]+1e-9
        near(row["certifiedDisagreement"],0)
    print("P2 independent replay passed")

if __name__=="__main__":
    verify(json.load(sys.stdin))
