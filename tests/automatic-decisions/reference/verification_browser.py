"""Build, run dedicated browser verification and close preview."""
from pathlib import Path
import subprocess,sys,time,urllib.request,os
ROOT=Path(__file__).resolve().parents[3]
GUI=ROOT/"gui"
def main():
    subprocess.run(["npm","run","build"],cwd=GUI,check=True)
    # Start Vite directly so the terminated PID is the actual server.
    p=subprocess.Popen(["node","node_modules/vite/bin/vite.js","preview","--host","127.0.0.1","--port","4173","--strictPort"],cwd=GUI)
    try:
        for i in range(60):
            if p.poll() is not None:raise RuntimeError("Preview failed")
            try:
                with urllib.request.urlopen("http://127.0.0.1:4173",timeout=1):break
            except OSError:time.sleep(.25)
        else:raise RuntimeError("Preview timeout")
        subprocess.run(["node","../tests/browser/verificationPanel.mjs"],cwd=GUI,check=True)
    finally:
        p.terminate()
        try:p.wait(timeout=5)
        except subprocess.TimeoutExpired:p.kill();p.wait()
if __name__=="__main__":main()
