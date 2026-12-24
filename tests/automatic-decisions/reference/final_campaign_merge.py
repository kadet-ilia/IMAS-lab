"""Check exact shard coverage, recompute hashes and aggregate only complete runs."""
import hashlib,json,sys
from pathlib import Path
from collections import Counter
from final_campaign_audit import BLOCKS,ROOT
def merge(root):
    root=Path(root);expected={(b,64*i) for b in BLOCKS for i in range(8)}
    found=set();aggregates={b:Counter() for b in BLOCKS};hashes={};seeds=set();bases=set()
    for file in sorted(root.glob("e250-*-*/audit.json")):
        a=json.loads(file.read_text());m=json.loads((file.parent/"manifest.json").read_text())
        key=(a["block"],a["first"]);assert key in expected and key not in found
        assert a["last"]==a["first"]+64 and a["units"]==22 and a["calculationUnits"]==1408 and a["configurations"]==64
        assert a["sha256"]==m["sha256"]==hashlib.sha256((file.parent/"units.jsonl").read_bytes()).hexdigest()
        assert a["root"]==m["root"]==ROOT and m["schema"]=="imas-e2-final-shard-v1"
        assert (m["block"],m["first"],m["last"],m["units"],m["calculationUnits"],m["baseConfigurations"])==(a["block"],a["first"],a["last"],a["units"],a["calculationUnits"],a["configurations"])
        assert file.parent.name==f"e250-{key[0]}-{key[1]//64}"
        ss=set(a["unitSeeds"]);bb=set(a["baseHashes"])
        assert len(ss)==len(a["unitSeeds"])==1408 and len(bb)==len(a["baseHashes"])==64
        assert not seeds.intersection(ss) and not bases.intersection(bb)
        seeds.update(ss);bases.update(bb)
        found.add(key);aggregates[key[0]].update(a["metricSums"]);hashes[file.parent.name]=a["sha256"]
    assert found==expected,sorted(expected-found)
    assert len(seeds)==112640 and len(bases)==5120
    return dict(schema="imas-e2-final-summary-v1",baseConfigurations=5120,calculationUnits=112640,shards=80,blocks={b:dict(configurations=512,calculationUnits=11264,metricSums=dict(aggregates[b])) for b in BLOCKS},hashes=hashes,scientificAcceptance=False,scope="New E2.50 design. Does not substitute undocumented historical allocation of 94720 series or native field validation.")
if __name__=="__main__":print(json.dumps(merge(sys.argv[1]),indent=2,allow_nan=False))
