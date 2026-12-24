"""Additional independent checks for six events, sensitivity runs and storage."""
import itertools, json
from pathlib import Path
from audit import load, read, orders
from collections import Counter
import math
rows=load()
def propagate(s,e,mask):
    active={0}
    for i in map(int,s):
        u,v=e[i]
        if u in active and mask>>i&1:active.add(v)
    return len(active)
def exact(s,e,K,p):
    return sum(p**m.bit_count()*(100-p)**(len(s)-m.bit_count()) for m in range(1<<len(s)) if propagate(s,e,m)>=K)
# Independent exhaustive sufficiency test on a six-contact protocol via a subset transform.
e=[[0,1],[1,2],[2,3],[3,4],[0,2],[2,5]]
pairs=list(itertools.combinations('012345',2))
codes=[[],[]]
for s in itertools.permutations('012345'):
    key=sum(1<<i for i,(a,b) in enumerate(pairs) if s.index(a)<s.index(b))
    codes[exact(s,e,4,50)>=10**11].append(key)
bad=[False]*32768
for a in codes[0]:
    for b in codes[1]:bad[32767^(a^b)]=True
for j in range(15):
    for i in range(32768):bad[i]|=bad[i|(1<<j)]
good=[i for i,b in enumerate(bad) if not b]
assert all(i&min(good)==min(good) for i in good)
keys=[''.join(k) for i,k in enumerate(pairs) if min(good)>>i&1]
for r in rows[::32]:
    c=r['c']
    v=[s for s in orders if all(s.index(a)<s.index(b) for a,b in c['reveal'][:4])]
    for k,p in [('eta38',31),('eta68',16)]:
        b=r['variants'][k]
        for s in {b['low'],b['high'],b['delta']['low'],b['delta']['high']}:
            assert s in v
            a=exact(s,c['edges'],3,p)/10**14
            d=exact(s,c['edges'],3,50)/10**14-a
            for z,x in [(b,a),(b['delta'],d)]:
                if s==z['low']:assert math.isclose(x,z['L'],abs_tol=1e-14)
                if s==z['high']:assert math.isclose(x,z['H'],abs_tol=1e-14)
# Byte costs under explicit bit-packing conventions, excluding common metadata.
def size(r,n):
    return 2*len(r['M'])+n*math.ceil(len(r['M'])/8)
assert all(len(r['M'])<=8 for r in rows)
report={'sixPairs':keys,'sufficient':len(good),'Mcounts':dict(Counter(len(r['M']) for r in rows)),
'bytes':{n:[sum(size(r,n) for r in rows),512*7*n] for n in [1,10,100]}}
print(report)
assert json.loads(Path('checks.json').read_text('utf8')) == json.loads(json.dumps(report))
