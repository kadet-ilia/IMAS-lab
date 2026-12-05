"""Independent historical registry inventory; no claim about truth of cited results."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CATALOG = "gui/src/automaticDecisions/researchCatalog.js"
NAVIGATION = "gui/src/automaticDecisions/researchNavigation.js"
PREFIX = "research/automatic-decisions/"


def parse_registry(text):
    decoder = json.JSONDecoder()
    def read(name):
        marker = "export const " + name + "="
        if text.count(marker) != 1:
            raise ValueError("Missing or repeated registry declaration: " + name)
        return decoder.raw_decode(text.split(marker, 1)[1].lstrip())[0]
    return read("RESEARCH_EVIDENCE"), read("RESEARCH_CATALOG")


def parse_owners(text):
    marker = "export const E2_STAGE_AREAS=Object.freeze({"
    if text.count(marker) != 1:
        raise ValueError("Missing stage ownership")
    body = text.split(marker, 1)[1].split("});", 1)[0]
    rows = re.findall(r"(\w+):Object\.freeze\(\[([\d,\s]+)\]\)", body)
    owners = {}
    for area, values in rows:
        for value in values.split(","):
            n = int(value)
            if n in owners:
                raise ValueError("Duplicate stage owner")
            owners[n] = area
    if set(owners) != set(range(1, 51)) or {a for a in owners.values()} != {"A1","A2","A3","A4","A5","A6","shared","archive","mixed"}:
        raise ValueError("Stage ownership incomplete")
    return owners


def registry_inventory(text, navigation, source_blobs):
    evidence, catalog = parse_registry(text)
    owners = parse_owners(navigation)
    ref = evidence.get("sourceRef")
    if not isinstance(ref, str) or not re.fullmatch(r"[a-f0-9]{40}", ref):
        raise ValueError("Invalid source revision")
    if evidence.get("scientificAcceptance") is not False or evidence.get("operationalApproval") is not False:
        raise ValueError("Unsupported approval in historical registry")
    expected = {"E2." + str(i) for i in range(1, 51)}
    areas, statuses, paths = {}, {}, set()
    for r in catalog:
        if r["id"] not in expected or not all(isinstance(r.get(k), str) and r[k] for k in ("title", "result", "status")):
            raise ValueError("Invalid or repeated stage")
        expected.remove(r["id"])
        if r.get("scientificAcceptance") is not False or r.get("operationalApproval") is not False:
            raise ValueError("Unsupported approval in stage")
        if not isinstance(r.get("sources"), list) or not r["sources"]:
            raise ValueError("Missing source")
        for p in r["sources"]:
            if not isinstance(p, str) or not re.fullmatch(r"[A-Za-z0-9_.-]+", p) or p in (".", ".."):
                raise ValueError("Invalid source path")
            paths.add(PREFIX + p)
        area = owners[int(r["id"][3:])]
        areas[area] = areas.get(area, 0) + 1
        statuses[r["status"]] = statuses.get(r["status"], 0) + 1
    if expected or len(catalog) != 50:
        raise ValueError("Registry does not cover exactly E2.1–E2.50")
    blobs = {}
    for p in sorted(paths):
        sha = source_blobs.get(p)
        if not isinstance(sha, str) or not re.fullmatch(r"[a-f0-9]{40}", sha):
            raise ValueError("Missing pinned source blob: " + p)
        blobs[p] = sha
    return dict(schema="imas-r5-p2-registry-v1", sourceRef=ref, total=50, byArea=areas,
                byStatus=statuses, sourceBlobs=blobs, scientificAcceptance=False,
                operationalApproval=False, scope="Inventory and provenance only; no independent scientific truth claim.")


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True, encoding="utf-8").strip()


def inspect(repo=ROOT):
    raw = (repo / CATALOG).read_bytes()
    text = raw.decode("utf-8")
    evidence, _ = parse_registry(text)
    ref = evidence.get("sourceRef")
    if not isinstance(ref, str) or not re.fullmatch(r"[a-f0-9]{40}", ref):
        raise ValueError("Invalid source revision")
    listing = git(repo, "ls-tree", "-r", "--full-tree", ref, "--", PREFIX)
    blobs = {}
    for line in listing.splitlines():
        meta, name = line.split("\t", 1)
        mode, kind, sha = meta.split()
        if kind == "blob" and mode in ("100644", "100755"):
            blobs[name] = sha
    report = registry_inventory(text, (repo / NAVIGATION).read_text(encoding="utf-8"), blobs)
    report.update(commit=git(repo, "rev-parse", "HEAD"), catalogSha256=hashlib.sha256(raw).hexdigest(),
                  navigationSha256=hashlib.sha256((repo / NAVIGATION).read_bytes()).hexdigest())
    return report


if __name__ == "__main__":
    report = inspect()
    output = Path(sys.argv[1])
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
