"""Check R0 snapshot from a local Git checkout. Read-only; no network or data import."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, help="Optional path for the JSON report (must not be the baseline manifest)")
    args = parser.parse_args()
    base = Path(__file__).resolve().with_name("baseline.json")
    if args.report and args.report.resolve() == base:
        parser.error("report must not overwrite baseline.json")
    manifest = json.loads(base.read_text(encoding="utf-8"))
    root = Path(git(base.parent, "rev-parse", "--show-toplevel").decode().strip())
    ref = manifest["baselineCommit"]
    actual_tree = git(root, "rev-parse", ref + "^{tree}").decode().strip()
    entries = {}
    for entry in git(root, "ls-tree", "-r", "-z", ref).split(b"\0"):
        if entry:
            meta, name = entry.split(b"\t", 1)
            mode, kind, sha = meta.decode().split()
            if kind == "blob":
                entries[name.decode("utf-8")] = (mode, sha)
    errors = []
    if actual_tree != manifest["baselineTree"]:
        errors.append("tree mismatch")
    paths = [item["path"] for item in manifest["blobs"]]
    if len(paths) != len(set(paths)):
        errors.append("duplicate paths")
    for item in manifest["blobs"]:
        if entries.get(item["path"]) != (item["mode"], item["gitBlob"]):
            errors.append("baseline blob mismatch: " + item["path"])
    fixture = manifest["fixture"]
    fixture_bytes = git(root, "show", ref + ":" + fixture["path"])
    actual_hash = hashlib.sha256(fixture_bytes).hexdigest()
    if actual_hash != fixture["declaredSha256"]:
        errors.append("fixture SHA-256 mismatch")
    payload = json.loads(fixture_bytes)
    if len(payload["records"]) != fixture["records"] or payload["seed"] != fixture["seed"]:
        errors.append("fixture record count or seed mismatch")
    report = {
        "baselineCommit": ref, "baselineTree": actual_tree,
        "checkedBlobs": len(paths), "fixtureSha256": actual_hash,
        "status": "pass" if not errors else "fail", "errors": errors,
        "scope": "immutable Git tree and fixture bytes only; no test execution",
        "scientificAcceptance": False, "operationalApproval": False
    }
    output = json.dumps(report, ensure_ascii=False, indent=2)
    print(output)
    if args.report:
        args.report.write_text(output + "\n", encoding="utf-8")
    return int(bool(errors))

if __name__ == "__main__":
    sys.exit(main())
