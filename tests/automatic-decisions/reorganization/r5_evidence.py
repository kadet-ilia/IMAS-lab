"""Commit/run-bound integrity records for R5 CI artifacts (not signatures)."""
import hashlib
import json
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
SEVERITIES = ("info", "low", "moderate", "high", "critical", "total")
EXPECTED_REF = {"adaptive-replay", "heterogeneous-replay", "article-parity", "extended-reference",
                "next-reference", "late-reference", "audited-reference", "unit-tests", "browser"}


def read_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def digest(path):
    if not path.is_file() or path.is_symlink():
        return None
    h = hashlib.sha256()
    try:
        with path.open("rb") as file:
            for block in iter(lambda: file.read(1024 * 1024), b""):
                h.update(block)
    except OSError:
        return None
    return h.hexdigest()


def browser_names(repo=REPO):
    return {p.stem for p in (repo / "tests/browser").glob("*.mjs")} - {"e2Navigation", "reorganizationR5"}


def required_files(kind, repo=REPO):
    if kind == "reference":
        return {"commit.txt", "p2-registry.json", "verification/verification.json"} | {"verification/" + n + ".log" for n in EXPECTED_REF}
    if kind == "routes":
        return {"routes.json", "build.log", "browser.log"}
    if kind == "browser":
        return {"status.tsv", "build.log", "postbuild.log"} | {n + ".log" for n in browser_names(repo)}
    if kind == "security":
        return {"security-evidence.json", "npm-audit-production.json", "npm-audit-full.json"}
    raise ValueError("Unknown evidence type")


def seal(directory, kind, env=os.environ, repo=REPO):
    directory.mkdir(parents=True, exist_ok=True)
    files = {name: digest(directory / name) for name in sorted(required_files(kind, repo))}
    data = dict(schema="imas-r5-artifact-v1", kind=kind, commit=env.get("GITHUB_SHA"),
                runId=env.get("GITHUB_RUN_ID"), runAttempt=env.get("GITHUB_RUN_ATTEMPT"), files=files)
    (directory / "manifest.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


def verify_seal(directory, kind, env, repo=REPO):
    obj = read_json(directory / "manifest.json")
    if not isinstance(obj, dict) or obj.get("schema") != "imas-r5-artifact-v1" or obj.get("kind") != kind:
        return False
    if any(not env.get(k) or obj.get(f) != env.get(k)
           for k, f in (("GITHUB_SHA", "commit"), ("GITHUB_RUN_ID", "runId"), ("GITHUB_RUN_ATTEMPT", "runAttempt"))):
        return False
    files = obj.get("files")
    if not isinstance(files, dict) or set(files) != required_files(kind, repo):
        return False
    return all(isinstance(value, str) and len(value) == 64 and digest(directory / name) == value
               for name, value in files.items())


def clean_audit(directory, repo, env):
    obj = read_json(directory / "security-evidence.json")
    if not isinstance(obj, dict) or obj.get("schema") != "imas-r5-dependency-security-v1":
        return False
    lock = digest(repo / "gui/package-lock.json")
    if (not lock or obj.get("commit") != env.get("GITHUB_SHA") or obj.get("mode") != "audit"
            or obj.get("originalLockSha256") != lock or obj.get("lockSha256") != lock
            or obj.get("securityPassed") is not True or obj.get("releaseApproved") is not False):
        return False
    audits = obj.get("audits")
    if not isinstance(audits, dict) or set(audits) != {"production", "full"}:
        return False
    for scope in ("production", "full"):
        f = directory / ("npm-audit-" + scope + ".json")
        raw, summary = read_json(f), audits[scope]
        if not isinstance(raw, dict) or raw.get("auditReportVersion") != 2 or raw.get("error") or raw.get("vulnerabilities") != {}:
            return False
        counts = raw.get("metadata")
        counts = counts.get("vulnerabilities") if isinstance(counts, dict) else None
        if not isinstance(counts, dict) or any(type(counts.get(k)) is not int or counts[k] != 0 for k in SEVERITIES):
            return False
        if not isinstance(summary, dict) or summary.get("sha256") != digest(f) or summary.get("exitCode") != 0 or summary.get("total") != 0:
            return False
    return True


if __name__ == "__main__":
    seal(Path(sys.argv[1]), sys.argv[2])
