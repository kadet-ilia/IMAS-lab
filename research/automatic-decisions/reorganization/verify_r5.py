"""Fail-closed R5 acceptance from current-commit CI evidence, not historical status."""
import hashlib
import json
import os
import re
import sys
from pathlib import Path

root = Path(sys.argv[1])
commit = os.environ.get("GITHUB_SHA")
checks = []
def check(name, ok, detail=None):
    checks.append(dict(id=name, status="passed" if ok else "failed", detail=detail))
def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None

check("commit", bool(commit and re.fullmatch(r"[a-f0-9]{40}", commit)))
for key in ("REFERENCE", "ROUTES", "BROWSER"):
    v = os.environ.get("R5_" + key)
    check("job-" + key.lower(), v == "success", v)
expected = {f"A{i}.{j}" for i, n in enumerate((5, 4, 5, 4, 4, 4), 1) for j in range(1, n+1)}
routes = []
for i in range(1, 7):
    a = "A" + str(i)
    p = load(root / ("r5-routes-" + a) / "routes.json")
    valid = isinstance(p, dict) and p.get("commit") == commit and p.get("area") == a and isinstance(p.get("routes"), list)
    check("artifact-" + a, valid)
    if valid:
        routes.extend(p["routes"])
ids = [r.get("id") for r in routes if isinstance(r, dict)]
check("26-unique-routes", len(ids) == len(expected) and set(ids) == expected, ids)
for r in routes:
    check("route-" + str(r.get("id")), r.get("status") == "passed" and r.get("exportsStable") is True and bool(re.fullmatch(r"[a-f0-9]{64}", str(r.get("payloadHash", "")))), r.get("error"))
report = load(root / "r5-reference" / "verification" / "verification.json")
payload = None
if isinstance(report, dict) and isinstance(report.get("payload"), str):
    body = report["payload"]
    if hashlib.sha256(body.encode()).hexdigest() == report.get("sha256"):
        try:
            payload = json.loads(body)
        except ValueError:
            pass
valid = isinstance(payload, dict) and payload.get("commit") == commit
check("independent-reference-envelope", valid)
expected_ref = {"adaptive-replay","heterogeneous-replay","article-parity","extended-reference","next-reference","late-reference","audited-reference","unit-tests","browser"}
if valid:
    records = payload.get("checks", [])
    check("reference-check-set", len(records) == len(expected_ref) and {r.get("id") for r in records} == expected_ref)
    for r in records:
        name = r["id"]
        log = root / "r5-reference" / "verification" / (name + ".log")
        digest = hashlib.sha256(log.read_bytes()).hexdigest() if log.is_file() else None
        check("reference-" + name, r.get("status") == "passed" and r.get("exitCode") == 0 and digest is not None and digest == r.get("logSha256"))
    check("no-external-approval-in-reference", payload.get("scientificAcceptance") is False and payload.get("operationalAcceptance") is False)
try:
    lines = (root / "r5-browser" / "status.tsv").read_text(encoding="utf-8").splitlines()
    actual = [tuple(l.split("\t")) for l in lines]
except OSError:
    actual = []
repo = Path(__file__).resolve().parents[3]
expected_browser = {p.stem for p in (repo / "tests/browser").glob("*.mjs")} - {"e2Navigation", "reorganizationR5"}
check("complete-browser-regression", len(actual) == len(expected_browser) and set(actual) == {(x, "passed") for x in expected_browser}, actual)
accepted = all(c["status"] == "passed" for c in checks)
result = dict(schema="imas-e2-r5-acceptance-v1", commit=commit, checks=checks,
              routes=routes, programmaticAcceptance=accepted,
              syntheticModelAcceptance=accepted, scientificAcceptance=False,
              operationalApproval=False, independentPeerReview=False,
              externalFieldValidation=False, fullProjectCampaign=False,
              scope="Frozen article reproduction, independent reference implementations, finite synthetic route cases and browser regression; no external scientific or operational certification.")
root.mkdir(parents=True, exist_ok=True)
(root / "acceptance.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(result, ensure_ascii=False))
sys.exit(0 if accepted else 1)
