"""Independent stdlib audit of A1-P2 derived results; no JS calls."""
import csv, io, json, math, statistics, sys
import xml.etree.ElementTree as ET

def near(a, b):
    assert math.isclose(a, b, rel_tol=2e-8, abs_tol=2e-10), (a, b)

def expected_value(c, variant, row, metric, record):
    if variant == "equalWork":
        factor = 1.0
        if metric == "fn":
            metric, factor = "miss", 1 / c["prior"]
        elif metric == "fp":
            metric, factor = "false", 1 / (1 - c["prior"])
        idx = ["coverage", "loss", "miss", "false"].index(metric)
        if metric == "loss":
            factor *= max(c[k] for k in ("b", "f", "d", "c"))
        values = [b[idx] * factor for b in row["blockValues"]]
        return statistics.variance(values) / len(values) * row["totalGroupDraws"]
    key, factor = metric, 1.0
    if metric == "coverage":
        key = "abstain"
    elif metric == "miss":
        key, factor = "fn", c["prior"]
    elif metric == "false":
        key, factor = "fp", 1 - c["prior"]
    if metric == "loss":
        factor *= max(c[k] for k in ("b", "f", "d", "c"))
    idx = ["fn", "fp", "loss", "abstain"].index(key)
    return record["truth"]["variance"][row["kind"]][idx] * factor**2 / row["N"]

def check(data):
    c = data["config"]
    B = len(c["groups"])
    checked = 0
    for v in data["variants"]:
        variant = v["variant"]
        original = {(r["rep"], r["kind"]): (r, record) for record in v["records"] for r in record["summary"]}
        direct = "direct" if variant == "equalWork" else 0
        for metric, audit in v["audits"].items():
            for a in audit:
                row, record = original[(a["rep"], a["kind"])]
                baseline, base_record = original[(a["rep"], direct)]
                if variant == "equalWork":
                    pilot = row["pilotBlocks"] * c["workParticles"] * B
                    main = row["N"] * c["workParticles"] * B
                    total = c["mcN"] // c["workParticles"] * c["workParticles"] * B
                else:
                    pilot = row["pilotN"] * B
                    main = row["N"] * B
                    total = c["mcN"] * B
                assert pilot + main == total == a["work"] == a["referenceWork"]
                assert a["pilot"] == pilot and a["main"] == main and a["workVerified"]
                x = expected_value(c, variant, row, metric, record)
                y = expected_value(c, variant, baseline, metric, base_record)
                near(a["value"], x)
                near(a["reference"], y)
                if y == 0:
                    assert a["ratio"] is None
                else:
                    near(a["ratio"], x/y)
                checked += 1
        report = v["report"]
        assert report["scientificAcceptance"] is False and report["operationalApproval"] is False
        table = list(csv.DictReader(io.StringIO(v["csv"]), delimiter=";"))
        assert len(table) == len(report["rows"])
        for a,b in zip(table,report["rows"]):
            near(float(a["loss"]),b["loss"])
        svg = ET.fromstring(v["svg"])
        assert svg.tag.endswith("svg") and "NaN" not in v["svg"]
        for q in report["quality"]:
            errors = [r["loss"]-r["exactLoss"] for r in v["rows"] if r["algorithm"]==q["algorithm"]]
            near(q["rmse"], math.sqrt(statistics.mean(e*e for e in errors)))
    for p in data["designs"]:
        def sufficient(n):
            radius = p["lossMax"] * math.sqrt(2 * math.log(2 * p["family"] / p["alpha"]) / n)
            deviation = p["effect"] - radius
            return deviation > 0 and math.exp(-n * deviation**2 / (2 * p["lossMax"]**2)) <= 1-p["power"]
        lo, hi = 1, 1
        while not sufficient(hi):
            hi *= 2
        while lo < hi:
            mid = (lo+hi)//2
            if sufficient(mid):
                hi = mid
            else:
                lo = mid+1
        assert p["required"] == lo
        assert p["additional"] == max(0,lo-p["actual"])
    return {"status":"passed","budget_metric_rows":checked,"designs":len(data["designs"]),"variants":len(data["variants"]),"scientificAcceptance":False,"operationalApproval":False}

if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as file:
        result = check(json.load(file))
    print(json.dumps(result,ensure_ascii=False))
