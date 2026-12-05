"""Negative controls for P1 acceptance. Synthetic reports, not acceptance evidence."""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "research/automatic-decisions/reorganization"))
from r5_evidence import digest, seal
from verify_r5 import COUNTS, EXPECTED_REF, evaluate
from verify_p2_registry import CATALOG, NAVIGATION, PREFIX, registry_inventory


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding="utf-8")


class AcceptanceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "evidence"
        self.repo = Path(self.temp.name) / "repo"
        self.env = dict(GITHUB_SHA="a"*40, GITHUB_RUN_ID="100", GITHUB_RUN_ATTEMPT="1",
                        R5_REFERENCE="success", R5_ROUTES="success", R5_BROWSER="success", R5_SECURITY="success",
                        R5_AGGREGATOR_TESTS="success")
        self.root.mkdir()
        (self.repo / "tests/browser").mkdir(parents=True)
        for name in ("verify", "rare", "e2Navigation", "reorganizationR5"):
            (self.repo / ("tests/browser/" + name + ".mjs")).touch()
        write_json(self.repo / "gui/package-lock.json", {"lockfileVersion":3})
        for i, n in enumerate(COUNTS, 1):
            area = f"A{i}"
            directory = self.root / ("r5-routes-" + area)
            write_json(directory / "routes.json", dict(commit=self.env["GITHUB_SHA"], area=area,
                routes=[dict(id=f"{area}.{j}",status="passed",exportsStable=True,payloadHash="b"*64)
                        for j in range(1,n+1)]))
            for f in ("build.log","browser.log"):
                (directory / f).write_text("ok",encoding="utf-8")
            seal(directory,"routes",self.env,self.repo)
        directory = self.root / "r5-reference/verification"
        directory.mkdir(parents=True)
        checks = []
        for name in EXPECTED_REF:
            f = directory / (name+".log")
            f.write_text("ok",encoding="utf-8")
            checks.append(dict(id=name,status="passed",exitCode=0,logSha256=digest(f)))
        self.ref = dict(schema="imas-e2-verification-v1", commit=self.env["GITHUB_SHA"],
                        runId=self.env["GITHUB_RUN_ID"],checks=checks,scientificAcceptance=False,operationalAcceptance=False)
        self.write_ref()
        (self.root/"r5-reference/commit.txt").write_text(self.env["GITHUB_SHA"]+"\n", encoding="utf-8")
        # Minimal synthetic registry fixture: never evidence of real scientific acceptance.
        catalog = [dict(id="E2."+str(i), title="test", status="test", result="test", sources=["test.md"], scientificAcceptance=False, operationalApproval=False) for i in range(1,51)]
        source = dict(sourceRef="c"*40, scientificAcceptance=False, operationalApproval=False)
        nav = "export const E2_STAGE_AREAS=Object.freeze({" + ",".join(a+":Object.freeze(["+",".join(map(str,ns))+"])" for a,ns in zip(("A1","A2","A3","A4","A5","A6","shared","archive","mixed"),[range(1,43),[43],[44],[45],[46],[47],[48],[49],[50]])) + "});"
        text = "export const RESEARCH_EVIDENCE="+json.dumps(source)+";\nexport const RESEARCH_CATALOG="+json.dumps(catalog)+";\n"
        (self.repo / CATALOG).parent.mkdir(parents=True,exist_ok=True)
        (self.repo / CATALOG).write_text(text,encoding="utf-8")
        (self.repo / NAVIGATION).write_text(nav,encoding="utf-8")
        inv = registry_inventory(text,nav,{PREFIX+"test.md":"d"*40})
        inv.update(commit=self.env["GITHUB_SHA"],catalogSha256=digest(self.repo/CATALOG),navigationSha256=digest(self.repo/NAVIGATION))
        write_json(self.root/"r5-reference/p2-registry.json",inv)
        seal(self.root/"r5-reference","reference",self.env,self.repo)
        self.browser = self.root / "r5-browser"
        self.browser.mkdir()
        for name in ("build","postbuild","rare","verify"):
            (self.browser / (name+".log")).write_text("ok",encoding="utf-8")
        (self.browser/"status.tsv").write_text("rare\tpassed\nverify\tpassed\n",encoding="utf-8")
        seal(self.browser,"browser",self.env,self.repo)
        self.security = self.root / "r5-security"
        self.security.mkdir()
        audits = {}
        for scope in ("production","full"):
            f = self.security / ("npm-audit-"+scope+".json")
            write_json(f,dict(auditReportVersion=2,vulnerabilities={},metadata={"vulnerabilities":{k:0 for k in ("info","low","moderate","high","critical","total")}}))
            audits[scope] = dict(total=0,exitCode=0,sha256=digest(f))
        lock = digest(self.repo/"gui/package-lock.json")
        write_json(self.security/"security-evidence.json",dict(schema="imas-r5-dependency-security-v1",
                   commit=self.env["GITHUB_SHA"],mode="audit",originalLockSha256=lock,lockSha256=lock,
                   securityPassed=True,releaseApproved=False,audits=audits))
        seal(self.security,"security",self.env,self.repo)

    def write_ref(self):
        body=json.dumps(self.ref)
        write_json(self.root/"r5-reference/verification/verification.json",
                   dict(payload=body,sha256=hashlib.sha256(body.encode()).hexdigest()))

    def result(self):
        return evaluate(self.root,self.repo,self.env)

    def test_complete_scoped_evidence(self):
        r=self.result()
        self.assertTrue(r["releaseReady"])
        self.assertTrue(r["programmaticAcceptance"])
        self.assertFalse(r["scientificAcceptance"])
        self.assertFalse(r["operationalApproval"])

    def test_p2_registry_wrong_digest_or_missing_source(self):
        f=self.root/"r5-reference/p2-registry.json"
        obj=json.loads(f.read_text())
        obj["catalogSha256"]="0"*64
        write_json(f,obj)
        seal(self.root/"r5-reference","reference",self.env,self.repo)
        self.assertFalse(self.result()["programmaticAcceptance"])
        obj["catalogSha256"]=digest(self.repo/CATALOG)
        obj["sourceBlobs"]={}
        write_json(f,obj)
        seal(self.root/"r5-reference","reference",self.env,self.repo)
        self.assertFalse(self.result()["historicalRegistryInventoryPassed"])

    def test_stale_attempt(self):
        self.env["GITHUB_RUN_ATTEMPT"]="2"
        self.assertFalse(self.result()["programmaticAcceptance"])

    def test_missing_and_modified_browser_logs(self):
        (self.browser/"rare.log").unlink()
        self.assertFalse(self.result()["programmaticAcceptance"])
        (self.browser/"rare.log").write_text("changed",encoding="utf-8")
        self.assertFalse(self.result()["programmaticAcceptance"])

    def test_duplicate_route_even_with_new_seal(self):
        directory=self.root/"r5-routes-A1"
        p=json.loads((directory/"routes.json").read_text())
        p["routes"][0]["id"]=p["routes"][1]["id"]
        write_json(directory/"routes.json",p)
        seal(directory,"routes",self.env,self.repo)
        self.assertFalse(self.result()["programmaticAcceptance"])

    def test_bad_reference_shape_and_foreign_run(self):
        self.ref["checks"]=[None]
        self.write_ref()
        seal(self.root/"r5-reference","reference",self.env,self.repo)
        self.assertFalse(self.result()["programmaticAcceptance"])
        self.ref["runId"]="99"
        self.write_ref()
        seal(self.root/"r5-reference","reference",self.env,self.repo)
        self.assertFalse(self.result()["programmaticAcceptance"])

    def test_aggregator_controls_are_mandatory(self):
        self.env["R5_AGGREGATOR_TESTS"]="failure"
        self.assertFalse(self.result()["programmaticAcceptance"])

    def test_dependency_failure_does_not_invalidate_numerical_evidence(self):
        self.env["R5_SECURITY"]="failure"
        r=self.result()
        self.assertTrue(r["programmaticAcceptance"])
        self.assertFalse(r["dependencySecurityPassed"])
        self.assertFalse(r["releaseReady"])

    def test_forged_clean_audit_and_wrong_lock_rejected(self):
        f=self.security/"npm-audit-full.json"
        write_json(f,dict(auditReportVersion=2,vulnerabilities={"vite":{}},metadata={"vulnerabilities":{"total":0}}))
        seal(self.security,"security",self.env,self.repo)
        self.assertFalse(self.result()["dependencySecurityPassed"])
        write_json(self.repo/"gui/package-lock.json",{"lockfileVersion":3,"changed":True})
        self.assertFalse(self.result()["releaseReady"])


if __name__ == "__main__":
    unittest.main()
