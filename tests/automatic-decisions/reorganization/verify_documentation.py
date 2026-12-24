"""Verify the E2 documentation migration against its immutable Git inventory.

This verifies a documentation revision, not experimental correctness.
Run from any directory inside the checkout, with baseline Git history available.
"""
import json
import posixpath
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote

PREFIX = "research/automatic-decisions/"
MANIFEST = PREFIX + "documentation-review.json"
NAV = "gui/src/automaticDecisions/researchNavigation.js"
CATALOG = "gui/src/automaticDecisions/researchCatalog.js"
GUARD = PREFIX + "reorganization/verify_documentation.py"
# Two independent references gained additional checks after the migration.
# Preserve the original inventory and pin the exact reviewed replacements.
REVISED_REFERENCES = {
    "reference/dynamics_p2_reference.py": "6dcd4d705fe5d84791a3eb6ed3f0557cda18119a",
    "reference/queue_full_p2_reference.py": "c446e1f5e5e511bf2e5ea7513d99bb29433ef888",
}
ROOT = Path(__file__).resolve().parents[3]
SHA = re.compile(r"[0-9a-f]{40}\Z")
LINK = re.compile(r"!?\[[^\]\n]*\]\(\s*<?([^()\s<>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
ROUTE = re.compile(r'route\("(A[1-6]\.\d+)",\s*"([^"]+)"')
SCHEME = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def content(ref, path):
    return git("show", ref + ":" + path).decode("utf-8")


def tree(ref):
    result = {}
    for entry in git("ls-tree", "-r", "-z", "--long", ref).split(b"\0"):
        if not entry:
            continue
        meta, name = entry.split(b"\t", 1)
        mode, kind, sha, size = meta.decode().split()
        if kind == "blob":
            result[name.decode("utf-8")] = (sha, int(size))
    return result


def relative_targets(path, text):
    for raw in LINK.findall(text):
        if raw.startswith(("#", "/", "//")) or SCHEME.match(raw):
            continue
        target = unquote(raw.split("#", 1)[0].split("?", 1)[0])
        if target:
            yield posixpath.normpath(posixpath.join(posixpath.dirname(path), target))


def exists(target, listing):
    return target in listing or any(p.startswith(target.rstrip("/") + "/") for p in listing)


def check():
    # The documentation inventory belongs to the last revision before external archival.
    head = "87bb7052bfcd3d0bda89b4ca64325bdad3e02cd8"
    manifest = json.loads(content(head, MANIFEST))
    baseline = manifest["baselineCommit"]
    if not SHA.fullmatch(baseline) or manifest["schema"] != "imas-e2-documentation-review-v1":
        raise ValueError("Invalid manifest identity")
    before, after = tree(baseline), tree(head)
    expected_tree = git("rev-parse", baseline + "^{tree}").decode().strip()
    errors, warnings = [], []
    if expected_tree != manifest["baselineTree"]:
        errors.append("Baseline tree mismatch")
    initial = {p[len(PREFIX):]: v for p, v in before.items() if p.startswith(PREFIX)}
    entries = manifest["files"]
    names = [e["path"] for e in entries]
    if set(names) != set(initial) or len(names) != len(set(names)) or len(names) != manifest["baselineFiles"]:
        errors.append("Baseline inventory incomplete or duplicated")
    if manifest.get("scientificAcceptance") is not False or manifest.get("operationalApproval") is not False:
        errors.append("Unsupported approval in manifest")
    removed, changed, protected = set(), set(), set()
    counts = {}
    for e in entries:
        name, action = e["path"], e["action"]
        path = PREFIX + name
        counts[action] = counts.get(action, 0) + 1
        if initial.get(name) != (e["baselineBlob"], e["size"]):
            errors.append("Baseline blob/size mismatch: " + name)
        actual = after.get(path)
        if action == "remove_current_copy":
            removed.add(path)
            if actual is not None:
                errors.append("Obsolete live copy: " + name)
            expected_url = "https://github.com/kadet-ilia/IMAS-lab/blob/" + baseline + "/" + path
            if e.get("historicalUrl") != expected_url:
                errors.append("Unpinned archive URL: " + name)
        elif action in ("preserve_blob", "preserve_document"):
            protected.add(path)
            expected_blob = before.get(path)
            if name in REVISED_REFERENCES:
                expected_blob = tree(REVISED_REFERENCES[name]).get(path)
            if expected_blob is None or actual != expected_blob:
                errors.append("Protected file changed: " + name)
        elif action in ("update", "update_context"):
            changed.add(path)
            if actual is None or actual == before.get(path):
                errors.append("Declared update missing: " + name)
        else:
            errors.append("Unknown action: " + action)
    added = {PREFIX + p for p in manifest["added"]}
    expected = ({PREFIX + n for n in names} - removed) | added
    actual_paths = {p for p in after if p.startswith(PREFIX)}
    if expected != actual_paths:
        errors.append("Current inventory mismatch: missing=" + str(sorted(expected - actual_paths)) + " extra=" + str(sorted(actual_paths - expected)))
    current_docs = {p for p in changed | added if p.endswith(".md")} | {"README.md"}
    for path in sorted(current_docs):
        if path not in after:
            errors.append("Missing current document: " + path)
            continue
        for target in relative_targets(path, content(head, path)):
            if not exists(target, after):
                # Old unrelated broken references in the root historical README
                # are reported, but newly introduced/current E2 links fail.
                if path == "README.md" and path in before and target in set(relative_targets(path, content(baseline, path))) and target not in removed:
                    warnings.append("Pre-existing root README link: " + target)
                else:
                    errors.append("Broken current link: " + path + " -> " + target)
    # Search all tracked text for deleted filenames. Immutable historical
    # references remain valid; no executable path or relative Markdown link may
    # resolve to a removed live file.
    patterns = [posixpath.basename(p) for p in sorted(removed)]
    cmd = ["git", "-C", str(ROOT), "grep", "-I", "-l", "-F"]
    for n in patterns:
        cmd.extend(["-e", n])
    if patterns:
        proc = subprocess.run(cmd + [head, "--"], capture_output=True, text=True, encoding="utf-8")
        if proc.returncode not in (0, 1):
            errors.append("Git reference scan failed: " + proc.stderr.strip())
        for result in proc.stdout.splitlines():
            path = result.split(":", 1)[1]
            if path.endswith(".md"):
                for target in relative_targets(path, content(head, path)):
                    if target in removed:
                        errors.append("Removed live link: " + path + " -> " + target)
            elif path == CATALOG:
                raw = content(head, path)
                marker = 'export const RESEARCH_EVIDENCE='
                evidence = json.JSONDecoder().raw_decode(raw.split(marker, 1)[1].lstrip())[0]
                ref = evidence["sourceRef"]
                if not SHA.fullmatch(ref):
                    errors.append("Historical catalog is not commit-pinned")
                else:
                    historical = tree(ref)
                    for n in patterns:
                        if n in raw and PREFIX + n not in historical:
                            errors.append("Historical catalog source absent: " + n)
            elif path == MANIFEST or path == GUARD or path.endswith(".json"):
                # Baseline/plan/result manifests are not executable file links.
                continue
            elif path.endswith((".py", ".js", ".jsx", ".mjs", ".ts", ".tsx", ".yaml", ".yml", ".ps1", ".sh", ".bat", ".toml")):
                errors.append("Executable reference requires review: " + path)
            else:
                warnings.append("Other historical reference: " + path)
    # Validate canonical 26 route titles in the current navigation table.
    routes = ROUTE.findall((ROOT / NAV).read_text(encoding="utf-8"))
    index = content(head, PREFIX + "README.md")
    if len(routes) != 26 or len(set(r[0] for r in routes)) != 26:
        errors.append("Current navigation route count mismatch")
    for route_id, title in routes:
        if index.count("| " + route_id + " " + title + " |") != 1:
            errors.append("Route missing or repeated: " + route_id)
    return {
        "schema": "imas-e2-documentation-check-v1",
        "commit": head, "baselineCommit": baseline, "baselineFiles": len(initial),
        "currentFiles": len(actual_paths), "counts": counts, "routes": len(routes),
        "protectedBlobs": len(protected), "errors": sorted(set(errors)),
        "warnings": sorted(set(warnings)), "passed": not errors,
        "scientificAcceptance": False, "operationalApproval": False,
        "scope": "Archived documentation inventory and links at the reported commit, current navigation",
    }


if __name__ == "__main__":
    report = check()
    print(json.dumps(report, ensure_ascii=False, indent=2))
    sys.exit(0 if report["passed"] else 1)
