"""Verify every nested frequency and exact evaluation using separate Fraction reference."""
import json
import sys
from collections import defaultdict
from exact_interaction_reference import verify

def check(data):
    groups=defaultdict(list)
    for r in data:groups[(r["i"],r["rep"])].append(r)
    checks=0
    assert len(groups)==64
    for a in groups.values():
        a.sort(key=lambda r:r["m"])
        assert [r["m"] for r in a]==[500,2000,5000,20000,100000]
        base={k:v for k,v in a[0]["appliedModel"].items() if k!="m"}
        old=None
        for r in a:
            assert {k:v for k,v in r["appliedModel"].items() if k!="m"}==base
            assert r["calibrationDesign"]=="provided_nested"
            flat=[]
            for l in r["counts"]:
                for x in l:
                    for g in x:
                        assert sum(g)==r["m"]
                        flat.extend(g)
                        checks+=1
            if old is not None:
                assert all(x>=y for x,y in zip(flat,old))
                checks+=len(flat)
            old=flat
            assert r["actions"]["oracle"]==a[0]["actions"]["oracle"]
            checks+=1
    return {**verify(data),"nested_checks":checks,"pairs":len(groups)}
if __name__=="__main__":
    with open(sys.argv[1],encoding="utf-8") as f:data=json.load(f)
    print(json.dumps(check(data),indent=2))
