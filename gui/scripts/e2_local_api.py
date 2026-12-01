"""Local Python API, portable ZIP checkpoints, sampled total process-tree RSS.

No network server. The Node runner remains responsible for model validation,
stable seeds, per-unit durability and hash verification.
"""
from pathlib import Path
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "e2-local.mjs"
RECORD = re.compile(r"records/[0-9]{6}\.json\Z")

class LocalStudy:
    def __init__(self, directory, node="node"):
        self.directory = Path(directory).resolve()
        self.node = node

    def _invoke(self, *args):
        p = subprocess.run([self.node, str(SCRIPT), *map(str,args)],
                           capture_output=True, text=True, encoding="utf-8")
        if p.returncode:
            raise RuntimeError(p.stderr.strip() or f"Node exited with code {p.returncode}")
        return json.loads(p.stdout)

    def status(self):
        return self._invoke("status", self.directory)

    def archive(self, output):
        return self._invoke("archive", self.directory, Path(output).resolve())

    def run(self, config, *, workers=4, engine="node", python=sys.executable,
            heap_mb=512, max_units=None, timeout_ms=600000,
            max_record_bytes=64*1024*1024, monitor=False,
            rss_budget_mb=None, interval=.05):
        """RSS budget is sampled, not an OS hard memory limit.

        If enabled, terminate the runner on an observed excess; its committed
        checkpoint remains resumable. On Windows terminate() is not graceful;
        a stale writer.lock may require verified manual removal.
        """
        if rss_budget_mb is not None and (not isinstance(rss_budget_mb,(int,float)) or not 1<=rss_budget_mb<=1048576):
            raise ValueError("Invalid sampled RSS budget")
        if not .01<=interval<=1:
            raise ValueError("Sampling period must be 0.01–1 second")
        cmd=["run", str(Path(config).resolve()), str(self.directory),
             "--workers", str(workers), "--engine",engine,"--python",str(python),
             "--heap-mb",str(heap_mb),"--timeout-ms",str(timeout_ms),
             "--max-record-bytes",str(max_record_bytes)]
        if max_units is not None:cmd+=["--limit",str(max_units)]
        if not monitor and rss_budget_mb is None:return self._invoke(*cmd)
        import psutil
        start=time.perf_counter();peak=0;samples=0;limit=None if rss_budget_mb is None else rss_budget_mb*1024**2
        exceeded=False
        with tempfile.TemporaryFile() as out,tempfile.TemporaryFile() as err:
            p=subprocess.Popen([self.node,str(SCRIPT),*cmd],stdout=out,stderr=err)
            root=psutil.Process(p.pid)
            def terminate():
                try: descendants=root.children(recursive=True)
                except (psutil.NoSuchProcess,psutil.AccessDenied):descendants=[]
                try:root.terminate()
                except psutil.NoSuchProcess:pass
                for child in reversed(descendants):
                    try:child.terminate()
                    except (psutil.NoSuchProcess,psutil.AccessDenied):pass
                _,alive=psutil.wait_procs([root,*descendants],timeout=3)
                for child in alive:
                    try:child.kill()
                    except (psutil.NoSuchProcess,psutil.AccessDenied):pass
            try:
                while p.poll() is None:
                    try:procs=[root,*root.children(recursive=True)]
                    except (psutil.NoSuchProcess,psutil.AccessDenied):procs=[]
                    total=0
                    for process in procs:
                        try:total+=process.memory_info().rss
                        except (psutil.NoSuchProcess,psutil.AccessDenied):pass
                    peak=max(peak,total);samples+=1
                    if limit is not None and total>limit:
                        exceeded=True;terminate();break
                    time.sleep(interval)
            except BaseException:
                terminate();raise
            finally:p.wait()
            out.seek(0);err.seek(0)
            stdout=out.read().decode("utf-8",errors="replace")
            stderr=err.read().decode("utf-8",errors="replace")
        profile=dict(sampledTreePeakRssBytes=peak,samples=samples,intervalSeconds=interval,wallMs=(time.perf_counter()-start)*1000,budgetExceeded=exceeded,budgetBytes=limit)
        if self.directory.exists():
            dest=self.directory/"tree-profile.json";tmp=dest.with_suffix(".tmp")
            tmp.write_text(json.dumps(profile),encoding="utf-8");os.replace(tmp,dest)
        if exceeded:raise RuntimeError("Sampled RSS budget exceeded; committed results remain")
        if p.returncode:raise RuntimeError(stderr.strip() or f"Node exited with code {p.returncode}")
        return {**json.loads(stdout),**profile}

    def records(self):
        """Yield one integrity-verified local record at a time."""
        self.status()
        for file in sorted((self.directory/"records").glob("*.json")):
            yield json.loads(file.read_text(encoding="utf-8"))

    def pack(self, output):
        """Portable checkpoint, including out-of-order completed units.

        Derived status/summary/profile files are not authoritative and can be
        rebuilt by running with max_units=0 after restore.
        """
        output=Path(output).resolve()
        if output.exists():raise FileExistsError(output)
        lock=self.directory/"writer.lock"
        fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY)
        try:
            os.write(fd,json.dumps({"pid":os.getpid(),"operation":"pack"}).encode())
            self.status()
            output.parent.mkdir(parents=True,exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=output.parent,delete=False) as t:tmp=Path(t.name)
            try:
                with zipfile.ZipFile(tmp,"w",compression=zipfile.ZIP_DEFLATED,allowZip64=True) as z:
                    z.write(self.directory/"manifest.json","manifest.json")
                    for file in sorted((self.directory/"records").glob("*.json")):
                        z.write(file,"records/"+file.name)
                os.replace(tmp,output)
            finally:tmp.unlink(missing_ok=True)
        finally:os.close(fd);lock.unlink()
        return dict(bytes=output.stat().st_size,path=str(output))

    @classmethod
    def restore(cls, archive, directory, *, node="node", max_bytes=32*1024**3):
        target=Path(directory).resolve()
        if target.exists():raise FileExistsError(target)
        target.parent.mkdir(parents=True,exist_ok=True)
        tmp=Path(tempfile.mkdtemp(prefix=".e2-restore-",dir=target.parent))
        try:
            (tmp/"records").mkdir()
            with zipfile.ZipFile(archive) as z:
                entries=z.infolist();names=[v.filename for v in entries]
                if len(entries)>2001 or len(names)!=len(set(names)) or "manifest.json" not in names or sum(v.file_size for v in entries)>max_bytes:
                    raise ValueError("Invalid archive entries or extraction budget")
                for v in entries:
                    if v.filename!="manifest.json" and not RECORD.fullmatch(v.filename):raise ValueError("Unexpected archive member")
                    with z.open(v) as source,open(tmp/v.filename,"xb") as dest:shutil.copyfileobj(source,dest,1024*1024)
            study=cls(tmp,node);status=study.status()
            if target.exists():raise FileExistsError(target)
            os.rename(tmp,target)
            return status
        finally:
            if tmp.exists():shutil.rmtree(tmp)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node",default="node")
    sub=parser.add_subparsers(dest="command",required=True)
    p=sub.add_parser("run");p.add_argument("config");p.add_argument("directory");p.add_argument("--workers",type=int,default=4);p.add_argument("--engine",choices=["node","numpy"],default="node");p.add_argument("--heap-mb",type=int,default=512);p.add_argument("--limit",type=int);p.add_argument("--timeout-ms",type=int,default=600000);p.add_argument("--monitor",action="store_true");p.add_argument("--rss-budget-mb",type=float)
    p=sub.add_parser("status");p.add_argument("directory")
    for action in ("archive","pack"):
        p=sub.add_parser(action);p.add_argument("directory");p.add_argument("output")
    p=sub.add_parser("restore");p.add_argument("archive");p.add_argument("directory")
    a=parser.parse_args();study=LocalStudy(a.directory,a.node)
    if a.command=="run":v=study.run(a.config,workers=a.workers,engine=a.engine,heap_mb=a.heap_mb,max_units=a.limit,timeout_ms=a.timeout_ms,monitor=a.monitor,rss_budget_mb=a.rss_budget_mb)
    elif a.command=="restore":v=LocalStudy.restore(a.archive,a.directory,node=a.node)
    elif a.command=="status":v=study.status()
    else:v=getattr(study,a.command)(a.output)
    print(json.dumps(v,ensure_ascii=False))
if __name__=="__main__":
    try:main()
    except Exception as e:print(str(e),file=sys.stderr);sys.exit(1)
