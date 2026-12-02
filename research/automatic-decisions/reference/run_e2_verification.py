"""Execute the fixed E2.35 verification plan; record actual subprocess outcomes.

The report is an unsigned integrity envelope, never a scientific acceptance.
Run from an installed checkout (Node22, pinned Python requirements, npm ci).
"""
import argparse,hashlib,json,os,subprocess,sys,time,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3]
GUI=ROOT/"gui"
REF=ROOT/"research"/"automatic-decisions"/"reference"

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("output",type=Path);a=parser.parse_args()
    out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
    commit=subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
    env={**os.environ,"OPENBLAS_NUM_THREADS":"1","OMP_NUM_THREADS":"1","E2_PYTHON":sys.executable,"PYTHON":sys.executable}
    checks=[]
    def execute(id,commands,metrics=None):
        file=out/(id+".log");start=time.monotonic();rc=0
        with file.open("wb") as log:
            for cmd,cwd in commands:
                header=("$ "+json.dumps([str(x) for x in cmd])+"\n").encode();log.write(header);log.flush()
                try:rc=subprocess.run([str(x) for x in cmd],cwd=cwd,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=900).returncode
                except subprocess.TimeoutExpired:rc=124
                except OSError as e:log.write(str(e).encode());rc=127
                if rc:break
        result=None
        if rc==0 and metrics:
            try:result=json.loads(metrics.read_text(encoding="utf-8"))
            except (OSError,ValueError):rc=65
        record=dict(id=id,command=" ; ".join(" ".join(map(str,c)) for c,_ in commands),status="passed" if rc==0 else "failed",exitCode=rc,logSha256=hashlib.sha256(file.read_bytes()).hexdigest(),metrics=result,seconds=time.monotonic()-start)
        checks.append(record);print("E2.35_CHECK "+json.dumps(record,ensure_ascii=False),flush=True)
        if rc:
            print(file.read_text(encoding="utf-8",errors="replace")[-12000:],flush=True)
        return rc
    def node(script,*args,cwd=ROOT):return (["node",script,*args],cwd)
    def py(script,*args):return ([sys.executable,script,*args],ROOT)
    def npm(*args):return (["npm",*args],GUI)
    execute("adaptive-replay",[node("gui/scripts/e2-adaptive-replay-campaign.mjs",out/"adaptive.jsonl"),py(REF/"adaptive_replay.py",out/"adaptive.jsonl",out/"adaptive.json")],out/"adaptive.json")
    execute("heterogeneous-replay",[node("gui/scripts/e2-queue-replay-campaign.mjs",out/"queue.jsonl"),py(REF/"heterogeneous_replay.py",out/"queue.jsonl",out/"queue.json")],out/"queue.json")
    execute("article-parity",[py(REF/"experiment.py"),py(REF/"extra_checks.py"),npm("run","e2:fixtures"),npm("run","e2:parity")])
    execute("extended-reference",[node("../tests/reference/check-e2-extended.mjs",cwd=GUI),py(REF/"interaction_reference.py")])
    for name in ("next","late","audited"):
        execute(name+"-reference",[node("../tests/reference/check-e2-"+name+".mjs",out/(name+".json"),cwd=GUI)],out/(name+".json"))
    execute("unit-tests",[npm("run","test")])
    # Browser preview lifecycle is independent from report import. The
    # fixture used by the browser explicitly claims no completed checks.
    browserlog=out/"preview.log"
    with browserlog.open("wb") as log:
        preview=None
        try:
            # Build must be checked as part of this recorded command, not
            # assumed from a previous workflow.
            execute("browser",[( [sys.executable, str(REF/"verification_browser.py")],ROOT)])
        finally:
            pass
    payload=json.dumps(dict(schema="imas-e2-verification-v1",commit=commit,checks=checks,scientificAcceptance=False,operationalAcceptance=False,runId=os.environ.get("GITHUB_RUN_ID"),python=sys.version,node=subprocess.check_output(["node","--version"],text=True).strip()),ensure_ascii=False,separators=(",",":"))
    report=dict(payload=payload,sha256=hashlib.sha256(payload.encode()).hexdigest())
    (out/"verification.json").write_text(json.dumps(report,ensure_ascii=False),encoding="utf-8")
    print("E2.35_FINAL "+json.dumps(dict(commit=commit,passed=sum(v["status"]=="passed" for v in checks),total=len(checks),sha256=report["sha256"],scientificAcceptance=False)),flush=True)
    return 0 if all(v["status"]=="passed" for v in checks) else 1
if __name__=="__main__":sys.exit(main())
