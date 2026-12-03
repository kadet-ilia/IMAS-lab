"""Independent Python oracle for E1 T2, on complete graph without isolation.
Usage: python tests/reference/check-e1-t2.py <trace.json>
Trace configuration must use T2, network_enabled=false, isolation_enabled=false,
n_sybil_agents=0, record_source_events=true and snapshots for every tick.
The oracle reconstructs D, reputation, tau, CUSUM, admission and M1–M4
from delivered q and proposal events; no JS estimator is invoked.
"""
import json
import math
import statistics
import sys
from pathlib import Path


def close(x, y, label):
    if x is None or y is None:
        assert x is y, (label, x, y)
    else:
        assert math.isclose(x, y, rel_tol=1e-10, abs_tol=1e-10), (label, x, y)


def verify(trace):
    c = trace["configuration"]
    assert c["trust_model"] == "T2"
    assert not c["network_enabled"] and not c["isolation_enabled"] and not c["n_sybil_agents"]
    n = c["n_agents"]
    direct = [[c["initial_trust"]] * n for _ in range(n)]
    tau = [c["initial_trust"]] * n
    z = [0.0] * n
    ev = trace["source_event_log"]["events"]
    snapshots = {s["step"]: s for s in trace["analytics"]["snapshots"]}
    assert len(snapshots) == len(trace["series"])
    reputations = {(r["step"], r["agent"]): r for r in trace["reputation"]}
    proposals = {}
    evidence = {}
    for e in ev:
        if e["kind"] == "proposal_final" and e["status"] == "delivered":
            proposals[e["step"], e["source"] - 1] = e["value"]
        if e["kind"] == "evidence" and e["status"] == "delivered":
            evidence[e["step"], e["observer"] - 1, e["target"] - 1] = e["value"]
    checks = 0
    for row in trace["series"]:
        t = row["step"]
        snap = snapshots[t]
        for i in range(n):
            for j in range(n):
                close(direct[i][j], snap["direct"][i*n+j], ("D", t, i, j))
                checks += 1
        values = [(i, proposals[t, i], max(tau[i], c["minimum_weight"])) for i in range(n)
                  if not c["t2_admission_enabled"] or tau[i] >= c["t2_admission_threshold"]]
        assert len(values) == row["available_agents"]
        if values:
            xs = [x for _, x, _ in values]
            w = [weight for _, _, weight in values]
            center = statistics.median(xs)
            cv = sorted([(min(center+c["clip_radius"], max(center-c["clip_radius"], x)), i, weight)
                         for i, x, weight in values])
            k = min(c["trim_each_side"], (len(cv)-1)//2)
            keep = cv[k:len(cv)-k]
            m3 = statistics.mean(x for x, _, _ in keep)
            total = sum(weight for _, _, weight in keep)
            m4 = sum(x*weight for x, _, weight in keep)/total if total > 1e-15 else m3
            project = lambda x: min(c["safe_action_max"], max(c["safe_action_min"], x))
            expected = [statistics.mean(xs), sum(x*weight for _, x, weight in values)/sum(w) if sum(w)>0 else None,
                        project(m3), project(m4)]
        else:
            expected = [None]*4
        for key, x in zip(("arithmetic_mean","trust_weighted_mean","trimmed_unweighted","proposed_robust"), expected):
            close(row[key], x, (key, t))
            checks += 1
        prev = tau[:]
        for i in range(n):
            for j in range(n):
                q = evidence[t, i, j]
                direct[i][j] = c["t2_lambda"]*direct[i][j] + (1-c["t2_lambda"])*q
        weights = [x+c["t2_epsilon"] for x in prev]
        for j in range(n):
            rep = sum(weights[i]*direct[i][j] for i in range(n))/sum(weights)
            tau[j] = statistics.median(c["t2_alpha"]*direct[i][j]+(1-c["t2_alpha"])*rep for i in range(n))
            qbar = statistics.median(evidence[t, i, j] for i in range(n))
            z[j] = max(0, z[j]+c["t2_quality_floor"]-qbar)
            r = reputations[t,j+1]
            close(prev[j], r["reputation"], ("pre_tau",t,j))
            close(tau[j], r["isolationScore"], ("post_tau",t,j))
            close(z[j], r["cusum"], ("z",t,j))
            checks += 3
    return checks


if __name__ == "__main__":
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    print(f"Independent T2 oracle: {verify(data)} checks passed")
