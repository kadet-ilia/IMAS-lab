"""Generate a read-only lexical source/dependency index from the frozen R0 Git commit."""
import argparse
import collections
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    base = Path(__file__).resolve().with_name("baseline.json")
    if args.output.resolve() == base:
        parser.error("output must not overwrite baseline.json")
    manifest = json.loads(base.read_text(encoding="utf-8"))
    root = Path(git(base.parent, "rev-parse", "--show-toplevel").decode().strip())
    ref = manifest["baselineCommit"]
    tree = {}
    for entry in git(root, "ls-tree", "-r", "-z", ref).split(b"\0"):
        if entry:
            meta, name = entry.split(b"\t", 1)
            _, kind, sha = meta.decode().split()
            if kind == "blob":
                tree[name.decode("utf-8")] = sha
    tracked = {x["path"] for x in manifest["sourceRegistry"]}
    if any(tree.get(x["path"]) != x["gitBlob"] for x in manifest["sourceRegistry"]):
        raise SystemExit("Baseline registry does not match Git tree")
    imports = re.compile(r"""\b(?:from\s*|import\s*(?:\(\s*)?)["']([^"'\n]+)["']""")
    workers = re.compile(r"""\bnew\s+URL\s*\(\s*["']([^"'\n]+)["']""")
    exported = re.compile(r"\bexport\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)")
    functions = re.compile(r"\b(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(")
    destructured = re.compile(r"\bexport\s+(?:const|let|var)\s*\{([^}]+)\}\s*=")
    file_inputs = re.compile(r"""type\s*=\s*["']file["']""")
    by_target = collections.defaultdict(set)
    rows = []
    for path in sorted(tree):
        if PurePosixPath(path).suffix not in {".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"}:
            continue
        src = git(root, "show", ref + ":" + path).decode("utf-8")
        deps = sorted(set(imports.findall(src) + workers.findall(src)))
        resolved = []
        unresolved = []
        for dep in deps:
            if not dep.startswith("."):
                continue
            target = posixpath.normpath(posixpath.join(posixpath.dirname(path), dep))
            candidates = [target, target+".js", target+".jsx", target+".mjs", target+"/index.js"]
            found = next((x for x in candidates if x in tree), None)
            if found:
                by_target[found].add(path)
                resolved.append(found)
            else:
                unresolved.append(dep)
        if path in tracked:
            names = set(exported.findall(src))
            for group in destructured.findall(src):
                names.update(x.strip() for x in group.split(",") if re.fullmatch(r"[A-Za-z_$][\w$]*", x.strip()))
            rows.append({"path": path, "gitBlob": tree[path], "exports": sorted(names),
                         "namedFunctions": sorted(set(functions.findall(src))),
                         "importsAndWorkerRefs": deps, "resolvedLocalRefs": sorted(set(resolved)),
                         "unresolvedLocalRefs": unresolved,
                         "fileInputLines": [i for i,line in enumerate(src.splitlines(),1) if file_inputs.search(line)]})
    identical = collections.defaultdict(list)
    for row in rows:
        path = row["path"]
        row["incomingStaticRefs"] = sorted(by_target[path])
        identical[row["gitBlob"]].append(path)
    report = {"schema": "imas-e2-r0-static-source-index-v1", "baselineCommit": ref,
              "indexedSourceFiles": len(rows), "files": rows,
              "identicalBlobGroups": [v for v in identical.values() if len(v)>1],
              "limitations": "Lexical index, not an AST or complete call graph. Comments, strings, computed paths, aliases, anonymous/default exports and external entry points require manual review. No incoming static reference does not prove dead code."}
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print("Indexed", len(rows), "JS/JSX/TS source files; report:", args.output)

if __name__ == "__main__":
    main()
