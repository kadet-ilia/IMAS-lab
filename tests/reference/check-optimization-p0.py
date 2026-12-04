"""Independent Python arithmetic reference for P0. Fixed policy actions are
exported by JS; distribution, losses, TV, confidence bounds and selection
are recomputed here without JS or third-party packages."""
import itertools
import json
import math
import sys

TOL = 1e-8
checks = 0


def eq(a, b):
    global checks
    assert a is not None and b is not None and abs(a - b) <= TOL, (a, b)
    checks += 1


def clip(v):
    return min(1.0, max(0.0, v))


def loss(c, a, x):
    return c["c"] if a == 2 else c["b"] * x if a == 0 else c["d"] if x else c["f"]


def count_law(n, u, rho):
    q = [(1-rho)*math.comb(n, j)*u**j*(1-u)**(n-j) for j in range(n+1)]
    q[0] += rho*(1-u)
    q[n] += rho*u
    return q


def delivery(n, q, drop):
    out = []
    for m in range(n+1):
        pm = math.comb(n, m)*(1-drop)**m*drop**(n-m)
        for k in range(m+1):
            out.append(pm*sum(q[j]*math.comb(j,k)*math.comb(n-j,m-k)/math.comb(n,m)
                              for j in range(n+1) if j>=k and n-j>=m-k))
    eq(sum(out), 1.0)
    return out


def evaluate(c, laws, actions, shape):
    L = cov = miss = fp = 0.0
    for ix, a in zip(itertools.product(*(range(v) for v in shape)), actions):
        for x in range(2):
            mass = (c["prior"] if x else 1-c["prior"])*math.prod(laws[x][g][i] for g,i in enumerate(ix))
            L += mass*loss(c,a,x)
            cov += mass*(a!=2)
            miss += mass*(a==0 and x==1)
            fp += mass*(a==1 and x==0)
    return cov,L,miss,fp


def hist_metrics(c, h):
    n0,n1 = map(sum,h)
    n = n0+n1
    return (1-(h[0][2]+h[1][2])/n,
            sum(h[x][a]*loss(c,a,x) for x in range(2) for a in range(3))/n,
            h[1][0]/n,h[0][1]/n,n0,n1)


def reference_static(f):
    cfg = f["config"]
    K = len(f["records"])
    for r in f["records"]:
        c = r["config"]
        p = c["prior"]
        L = max(c[k] for k in ("b","f","d","c"))
        assert c["family"] == "l1"
        eq(r["alphaCal"]+r["alphaMC"]+r["alphaTest"],cfg["alpha"]/K)
        assert r["nomSeed"] != r["testSeed"]
        radii = [min(2,math.sqrt(2/c["m"]*math.log((2**(n+1)-2)*2*len(c["groups"])/r["alphaCal"]))) for n in c["groups"]]
        D = 1-math.prod(1-v/2 for v in radii)
        true = [[delivery(n,count_law(n,c["u"][x][g],c["rho"][g]*c["rhoScale"]),c["drop"]) for g,n in enumerate(c["groups"])] for x in range(2)]
        nominal = [[delivery(n,[v/c["m"] for v in r["counts"][x][g]],c["drop"]) for g,n in enumerate(c["groups"])] for x in range(2)]
        for row in r["policies"]:
            m = str(row["method"])
            cov_test,R_test,miss_test,fp_test,n0,n1 = hist_metrics(c,r["testHist"][m])
            eq(row["testCoverage"],cov_test);eq(row["testLoss"],R_test)
            if n1: eq(row["testFN"],miss_test*(n0+n1)/n1)
            if n0: eq(row["testFP"],fp_test*(n0+n1)/n0)
            htest=math.sqrt(math.log(4*len(cfg["optMethods"])/r["alphaTest"])/(2*(n0+n1)))
            eq(row["testTight"],clip(cov_test-htest))
            eq(row["testUpperRisk"],min(L,R_test+L*htest))
            if r["actions"] is not None:
                cov,R,miss,fp = evaluate(c,true,r["actions"][m],r["shape"])
                eq(row["coverage"],cov);eq(row["loss"],R);eq(row["fn"],miss/p);eq(row["fp"],fp/(1-p))
            if m=="10":
                assert row["status"]=="oracle"
                continue
            if r["actions"] is not None:
                cov,R,miss,fp=evaluate(c,nominal,r["actions"][m],r["shape"])
                h=0.0
            else:
                cov,R,miss,fp,_,_=hist_metrics(c,r["nomHist"][m])
                h=math.sqrt(math.log(4*(len(cfg["optMethods"])-1)/r["alphaMC"])/(2*r["N"]))
            eq(row["nomCoverage"],cov);eq(row["nomLoss"],R)
            eq(row["calibrationTV"][0],D);eq(row["calibrationTV"][1],D);eq(row["mcHalfWidth"],h)
            e=cfg["optTV"]
            eq(row["upperRisk"],min(L,R+L*(h+min(1,D+e))))
            eq(row["fnUpper"],clip(clip((miss+h)/p+D)+e))
            eq(row["fpUpper"],clip(clip((fp+h)/(1-p)+D)+e))
            eq(row["tight"],clip(row["nominalTight"]-e))
            assert row["nominalTight"]+TOL>=clip(cov-h-D)
            if m!="6" or r["actions"] is None: eq(row["nominalTight"],clip(cov-h-D))
    result=f["summary"]
    rows=result["rows"]
    valid=[r for r in rows if r["status"]=="feasible"]
    assert valid and all(r["method"]!=10 for r in valid)
    best=min(valid,key=lambda r:(r["upperRisk"],r["cost"],r["id"]))
    eq(result["optimization"]["objective"],best["upperRisk"])
    assert result["optimization"]["bestId"]==best["id"]
    assert result["optimization"]["objectiveGap"]==0 and result["optimization"]["trueRiskGap"] is None


def reference_structure(f):
    c=f["config"]; L=max(c[k] for k in ("b","f","d","c")); K=len(f["rows"])
    a=f["alpha"]/2
    for r in f["rows"]:
        h=lambda n:math.sqrt(math.log(4*K/a)/(2*n))
        N=r["N"];eq(r["fn"],r["miss"]*N/r["N1"]);eq(r["fp"],r["false"]*N/r["N0"])
        eq(r["tight"],clip(clip(r["coverage"]-h(N))-c["optTV"]))
        eq(r["upperRisk"],min(L,r["loss"]+L*(h(N)+c["optTV"])))
        eq(r["fnUpper"],clip(clip(r["fn"]+h(r["N1"]))+c["optTV"]))
        eq(r["fpUpper"],clip(clip(r["fp"]+h(r["N0"]))+c["optTV"]))
    valid=[r for r in f["rows"] if r["status"]=="feasible"]
    best=min(valid,key=lambda r:(r["upperRisk"],r["cost"],r["objective"],r["partition"]))
    assert f["chosen"][2]==best["id"]
    eq(f["gain"]["mean"],f["summary"][0]["loss"]-f["summary"][2]["loss"])


if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as stream:
        data=json.load(stream)
    reference_static(data["small"]);reference_static(data["large"]);reference_structure(data["structure"])
    assert data["blocked"]["chosen"][2] is None
    assert all(r["status"]=="not_certified" and not r["pareto"] for r in data["blocked"]["rows"])
    print(f"P0 independent arithmetic reference: {checks} numerical comparisons passed")
