"""Fail-closed R5 acceptance from current-commit CI evidence, not historical status."""
import hashlib
import json
import os
import re
import sys
from pathlib import Path

from r5_evidence import REPO, EXPECTED_REF, browser_names, clean_audit, digest, read_json, verify_seal
from verify_p2_registry import CATALOG, NAVIGATION, registry_inventory

COUNTS = (5, 4, 5, 4, 4, 4)


def evaluate(root, repo=REPO, env=os.environ):
    commit = env.get("GITHUB_SHA")
    checks = []

    def check(name, ok, detail=None):
        checks.append(dict(id=name, status="passed" if ok else "failed", detail=detail))

    check("commit", bool(commit and re.fullmatch(r"[a-f0-9]{40}", commit)))
    for key in ("REFERENCE", "ROUTES", "BROWSER"):
        value = env.get("R5_" + key)
        check("job-" + key.lower(), value == "success", value)
    check("aggregator-negative-controls", env.get("R5_AGGREGATOR_TESTS") == "success")
    routes = []
    expected = {f"A{i}.{j}" for i, n in enumerate(COUNTS, 1) for j in range(1, n + 1)}
    for i, n in enumerate(COUNTS, 1):
        a = "A" + str(i)
        directory = root / ("r5-routes-" + a)
        check("seal-" + a, verify_seal(directory, "routes", env, repo))
        p = read_json(directory / "routes.json")
        valid = (isinstance(p, dict) and p.get("commit") == commit and p.get("area") == a
                 and isinstance(p.get("routes"), list)
                 and all(isinstance(r, dict) and isinstance(r.get("id"), str) for r in p["routes"]))
        check("artifact-" + a, valid)
        if valid:
            ids = [r["id"] for r in p["routes"]]
            check("area-" + a, len(ids) == n and set(ids) == {f"{a}.{j}" for j in range(1, n + 1)})
            routes.extend(p["routes"])
    ids = [r["id"] for r in routes]
    check("26-unique-routes", len(ids) == len(expected) and set(ids) == expected, ids)
    for r in routes:
        check("route-" + r["id"], r.get("status") == "passed" and r.get("exportsStable") is True
              and bool(re.fullmatch(r"[a-f0-9]{64}", str(r.get("payloadHash", "")))), r.get("error"))
    check("reference-integrity", verify_seal(root / "r5-reference", "reference", env, repo))
    inventory = read_json(root / "r5-reference" / "p2-registry.json")
    p2_valid = False
    try:
        expected_inventory = registry_inventory((repo / CATALOG).read_text(encoding="utf-8"),
            (repo / NAVIGATION).read_text(encoding="utf-8"), inventory["sourceBlobs"])
        expected_inventory.update(commit=commit, catalogSha256=digest(repo / CATALOG),
                                  navigationSha256=digest(repo / NAVIGATION))
        p2_valid = inventory == expected_inventory
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        pass
    check("p2-registry-provenance", p2_valid)
    refdir = root / "r5-reference" / "verification"
    report = read_json(refdir / "verification.json")
    payload = None
    if isinstance(report, dict) and isinstance(report.get("payload"), str):
        body = report["payload"]
        if hashlib.sha256(body.encode()).hexdigest() == report.get("sha256"):
            try:
                payload = json.loads(body)
            except ValueError:
                pass
    valid = (isinstance(payload, dict) and payload.get("schema") == "imas-e2-verification-v1"
             and payload.get("commit") == commit and bool(env.get("GITHUB_RUN_ID"))
             and payload.get("runId") == env.get("GITHUB_RUN_ID"))
    check("independent-reference-envelope", valid)
    if valid:
        records = payload.get("checks")
        shape = isinstance(records, list) and all(isinstance(r, dict) and isinstance(r.get("id"), str) for r in records)
        exact = shape and len(records) == len(EXPECTED_REF) and {r["id"] for r in records} == EXPECTED_REF
        check("reference-check-set", exact)
        if exact:
            for r in records:
                name = r["id"]
                d = digest(refdir / (name + ".log"))
                check("reference-" + name, r.get("status") == "passed" and r.get("exitCode") == 0
                      and d is not None and d == r.get("logSha256"))
        check("no-external-approval-in-reference", payload.get("scientificAcceptance") is False
              and payload.get("operationalAcceptance") is False)
    browserdir = root / "r5-browser"
    check("browser-integrity", verify_seal(browserdir, "browser", env, repo))
    try:
        actual = [tuple(l.split("\t")) for l in (browserdir / "status.tsv").read_text(encoding="utf-8").splitlines()]
    except (OSError, ValueError):
        actual = []
    names = browser_names(repo)
    check("complete-browser-regression", bool(names) and len(actual) == len(names)
          and set(actual) == {(x, "passed") for x in names}, actual)
    accepted = all(c["status"] == "passed" for c in checks)
    securitydir = root / "r5-security"
    security_checks = [
        dict(id="job-security", status="passed" if env.get("R5_SECURITY") == "success" else "failed"),
        dict(id="security-integrity", status="passed" if verify_seal(securitydir, "security", env, repo) else "failed"),
        dict(id="zero-audit-findings", status="passed" if clean_audit(securitydir, repo, env) else "failed"),
    ]
    security = all(c["status"] == "passed" for c in security_checks)
    return dict(schema="imas-e2-r5-acceptance-v1", commit=commit, checks=checks, routes=routes,
                securityChecks=security_checks, programmaticAcceptance=accepted,
                syntheticModelAcceptance=accepted, dependencySecurityPassed=security,
                releaseReady=accepted and security, historicalRegistryInventoryPassed=p2_valid, scientificAcceptance=False,
                operationalApproval=False, independentPeerReview=False,
                externalFieldValidation=False, fullProjectCampaign=False,
                scope="Frozen article reproduction, independent reference implementations, finite synthetic route cases and browser regression; no external scientific or operational certification. Release readiness covers the separate dependency gate, not field approval.")


def main():
    root = Path(sys.argv[1])
    result = evaluate(root)
    root.mkdir(parents=True, exist_ok=True)
    (root / "acceptance.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result["releaseReady"] else 1


if __name__ == "__main__":
    sys.exit(main())
