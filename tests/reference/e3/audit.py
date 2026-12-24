"""Independent exact replay using bit-parallel enumeration of all transmission masks."""
import sys, itertools, json
from fractions import Fraction
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[3] / "research" / "E3"))
from records import load, read

orders=[''.join(o) for o in itertools.permutations('0123456')]
masks=[sum(1<<j for j in range(128) if j>>i&1) for i in range(7)]
def risk(s,e):
    state=[(1<<128)-1,0,0,0,0,0]
    for i in s:
        u,v,m=e[i]
        state[v]|=state[u]&m
    one=two=0
    for b in state[1:]:
        two|=one&b
        one|=b
    return two.bit_count()

def exhaustive():
    x=read('pilot.json')
    for test in [dict(before='',risk=x['riskCheck'])]+x['partialOrders']:
        labels={}
        for r in x['runs']:
            s=r['order']
            if test['before'] and s.index(test['before'][0])>s.index(test['before'][1]):continue
            for prob,key in [(Fraction(1,2),'base'),(Fraction(31,100),'protectedMass')]:
                mass=0
                for m in range(32):
                    active={0}
                    for i in map(int,s):
                        a,b=x['edges'][i]
                        if a in active and m>>i&1:active.add(b)
                    if len(active)>=4:mass+=prob**m.bit_count()*(1-prob)**(5-m.bit_count())
                assert mass*x['denominator']==r[key]
            labels[s]=r['base']>=10**9
        pairs=[''.join(z) for z in itertools.combinations('01234',2)]
        codes={s:sum(1<<i for i,(a,b) in enumerate(pairs) if s.index(a)<s.index(b)) for s in labels}
        good=[j for j in range(1024) if not ({codes[s]&j for s in labels if labels[s]}&{codes[s]&j for s in labels if not labels[s]})]
        assert len(good)==test['risk']['count']
        assert [x for i,x in enumerate(pairs) if min(good)>>i&1]==test['risk']['keys']
if __name__=='__main__':
    exhaustive()
    count=0
    for r in load():
        c=r['c']
        edges={str(i):(*z,masks[i]) for i,z in enumerate(c['edges'])}
        v={s:risk(s,edges) for s in orders}
        assert v[c['ref']]/128==r['truth']
        for k,b in zip([0,4,10,16,21],r['curves']):
            keep={s:x for s,x in v.items() if all(s.index(a)<s.index(d) for a,d in c['reveal'][:k])}
            assert min(keep.values())==128*b['L']==keep[b['low']]
            assert max(keep.values())==128*b['H']==keep[b['high']]
            assert b['total']==len(keep) and b['yes']==sum(x>=13 for x in keep.values())
            assert b['W']==b['H']-b['L']
            if k==4:
                for remove in [None]+r['M']:
                    seen={}
                    for s,x in keep.items():
                        key=tuple(s.index(a)<s.index(d) for a,d in r['M'] if a+d!=remove)
                        seen.setdefault(key,set()).add(x>=13)
                    assert any(len(y)>1 for y in seen.values())==(remove is not None)
        assert r['gain']==100*(r['curves'][0]['W']-r['curves'][1]['W'])
        count+=len(v)
    print('OK',count,'orders, 128 masks each, all primary bounds, labels, minimality and pilot')
