"""Read the E3 manifest and verify the corresponding blocks."""
import json, hashlib
from pathlib import Path

def read(p): return json.loads(Path(p).read_text(encoding='utf-8'))
def load():
    manifest=read('manifest.json')
    rows=[]
    for b in manifest['blocks']:
        raw=read(b['name'])
        assert hashlib.sha256(raw['body'].encode()).hexdigest()==raw['hash']==b['digest']
        block=json.loads(raw['body'])
        assert block['revision']==manifest['revision']
        rows.extend(block['rows'])
    assert len(rows)==len(set(r['c']['id'] for r in rows))==512
    return rows
