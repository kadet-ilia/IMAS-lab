"""Independent check of the E3 grid for one initial source, distinct arcs and K=3."""
from audit import load, read, orders
from fractions import Fraction
from math import isclose, sqrt, log

def risks(c, sequences):
    # Fewer than three affected iff no direct success or exactly one
    # direct success followed by no successful transmission to a third agent.
    direct = {v: str(i) for i, (u, v) in enumerate(c['edges']) if u == 0}
    d = len(direct)
    links = [(direct[u], str(i)) for i, (u, v) in enumerate(c['edges']) if u in direct and v != 0]
    signatures = set()
    for seq in sequences:
        count = dict.fromkeys(direct.values(), 0)
        for a,b in links:
            count[a] += seq.index(a) < seq.index(b)
        signatures.add(tuple(sorted(count.values())))
    for step in range(21):
        p = Fraction(20-step,40)
        q = 1-p
        yield max(1-q**d-sum(p*q**(d-1+n) for n in sig) for sig in signatures)

def check():
    data = read('risk-temporal.json')
    assert len(data)==512
    for row, obs in zip(load(),data,strict=True):
        c = row['c']
        assert c['id']==obs['id'] and c['K']==3 and c['start']==[0]
        worst = ''.join(sorted('0123456',key=lambda i:c['edges'][int(i)][0]!=0))
        four = [s for s in orders if all(s.index(a)<s.index(b) for a,b in c['reveal'][:4])]
        for key,seqs in [('none',[worst]),('four',four),('all',[c['ref']])]:
            curve = list(risks(c,seqs))
            assert obs[key]==next(i*5 for i,x in enumerate(curve) if x<Fraction(1,10))
            if key=='four':
                assert all(isclose(float(a),b,abs_tol=1e-14) for a,b in zip(curve,obs['upper'],strict=True))
    sync = read('risk-sync.json')
    for req in sync['requirements']:
        rows = [r for r in sync['rows'] if r['scenario']==req['scenario']]
        assert len(rows)==21
        for i,r in enumerate(rows):
            assert r['defense']==i/20
            assert not i or rows[i-1]['dangerEvents']>=r['dangerEvents']
            upper = min(1,r['dangerEvents']/2500+sqrt(log(84/.05)/5000)) if i<20 else 0
            assert isclose(upper,r['riskUpper'])
        assert req['minimum']==next(r['defense'] for r in rows if r['riskUpper']<.1)
    print('Verified 512 temporal protocols at three information levels and 84 synchronous estimates.')

if __name__ == '__main__':
    check()
