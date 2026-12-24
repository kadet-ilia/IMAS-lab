"""Recompute in an isolated folder and compare each scientific record, including resume."""
from pathlib import Path
from audit import load, read
import tempfile,subprocess,shutil,json
files=['protocol.json','campaign.mjs','design.mjs']
def stable(r):return {k:v for k,v in r.items() if k not in ('ms','rss')}
with tempfile.TemporaryDirectory() as root:
    dest=Path(root)/'research/E3'
    dest.mkdir(parents=True)
    (Path(root)/'gui/src').mkdir(parents=True)
    for f in files:shutil.copyfile(Path(__file__).resolve().parents[3]/'research/E3'/f,dest/f)
    shutil.copyfile(Path(__file__).resolve().parents[3]/'gui/src/temporalE3.mjs',Path(root)/'gui/src/temporalE3.mjs')
    def run():return subprocess.run(['node','campaign.mjs'],cwd=dest,capture_output=True,text=True)
    a=run()
    assert a.returncode==0,a.stderr
    rows=[r for b in read(dest/'results/manifest.json')['blocks'] for r in json.loads(read(dest/'results'/b['name'])['body'])['rows']]
    assert list(map(stable,rows))==list(map(stable,load()))
    block=dest/'results/blocks/0.json'
    data=block.read_bytes()
    block.write_text('{}')
    assert run().returncode!=0
    block.write_bytes(data)
    (dest/'results/blocks/496.json').unlink()
    assert run().returncode==0
    assert block.read_bytes()==data
    print('512 scientific records identical, corruption rejected, partial archive resumed')
