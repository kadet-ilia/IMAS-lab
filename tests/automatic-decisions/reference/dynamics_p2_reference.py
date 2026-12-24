"""Independent Python replay of exogenous E2 P2 streams and oracle metrics.
Does not certify policy optimization, statistical assumptions, or field safety.
Usage: python dynamics_p2_reference.py [full-campaign.jsonl ...]
Without arguments, checks the frozen adjacent JSON fixture.
"""
import json
import math
import sys
from pathlib import Path

MASK = 2**32-1

def random32(seed):
    s = seed & MASK
    while True:
        s = (s + 0x6D2B79F5) & MASK
        z = ((s ^ (s >> 15)) * (s | 1)) & MASK
        z ^= (z + ((z ^ (z >> 7)) * (z | 61))) & MASK
        yield ((z ^ (z >> 14)) & MASK) / 2**32


def schedule(c, shift, seed):
    r = random32(seed)
    start = math.floor(c['steps'] * c['changeAt'])
    remain = c['steps'] - start
    markov = 0
    for t in range(c['steps']):
        u = next(r)
        k, j = c['dynScenario'], t-start
        if j < 0 or shift == 0 or k == 'stationary':
            yield 0
        elif k == 'gradual':
            yield shift * min(1, (j+1)/max(1, remain//2))
        elif k == 'recurrent':
            yield shift if j < remain//2 else 0
        elif k == 'periodic':
            yield shift if (j//c['dynPeriod']) % 2 == 0 else 0
        elif k == 'multiphase':
            yield shift * [.5, 1, .25][min(2, 3*j//remain)]
        elif k == 'markov':
            if j == 0:
                markov = 1
            elif u < c['dynSwitchProbability']:
                markov = 1-markov
            yield shift * markov
        else:
            yield shift


def model(c, a):
    var = c['dynScenario'] == 'variance'
    comp = c['dynCompound'] and not var
    prior = (1-a)*c['prior'] + a*.65 if comp else c['prior']
    drop = (1-a)*c['drop'] + a*.7 if comp else c['drop']
    q = [[], []]
    for x in range(2):
        for g, n in enumerate(c['groups']):
            p, rho = c['u'][x][g], c['rho'][g]*c['rhoScale']
            affected = comp or (x == 1 and g == 0)
            if affected and not var:
                p = (1-a)*p + a*.45
            if affected and (var or comp):
                rho = (1-a)*rho + a*(0 if rho > .5 else 1)
            q[x].append([(1-rho)*math.comb(n,j)*p**j*(1-p)**(n-j)
                         + rho*((1-p if j == 0 else 0)+(p if j == n else 0))
                         for j in range(n+1)])
    return prior, drop, q


def comb(n, k):
    return math.comb(n,k) if 0 <= k <= n else 0


def posterior(c, prior, q, obs):
    z = [1-prior, prior]
    for x in range(2):
        for g, (m,k) in enumerate(obs):
            n = c['groups'][g]
            z[x] *= math.fsum(p*comb(j,k)*comb(n-j,m-k)/math.comb(n,m)
                              for j,p in enumerate(q[x][g]))
    assert sum(z)>0, 'zero probability observation'
    return z[1]/sum(z)


def replay(c, unit, seeds):
    r = random32(seeds['stream'])
    for t,a in enumerate(schedule(c, unit['shift'], seeds['regime'])):
        prior,drop,q = model(c,a)
        x = int(next(r)<prior)
        obs = []
        for g,n in enumerate(c['groups']):
            u = next(r)
            cumulative, j = 0, n
            for i,p in enumerate(q[x][g][:-1]):
                cumulative += p
                if u < cumulative:
                    j = i
                    break
            delivered = [i for i in range(n) if next(r)>=drop]
            obs.append([len(delivered),sum(i<j for i in delivered)])
        yield t,x,a,obs,posterior(c,prior,q,obs)


def near(a,b):
    assert (a is None and b is None) or (a is not None and b is not None and math.isclose(a,b,abs_tol=1e-9,rel_tol=1e-9)), (a,b)


def evaluate(c, rows, actions):
    n = len(rows)
    n1 = sum(r[1] for r in rows)
    totals = []
    for j in range(4):
        L, auto, miss, fp, risk, preference = [],0,0,0,0,0
        for (_,x,_,_,p), aa in zip(rows,actions):
            a = aa[j]
            assert a in (0,1,2)
            L.append(c['c'] if a==2 else c['b']*x if a==0 else c['d'] if x else c['f'])
            auto += a!=2
            miss += x==1 and a==0
            fp += x==0 and a==1
            rr = (c['b']*p,c['f']+(c['d']-c['f'])*p)
            risk += a!=2 and rr[a]>c['c']+1e-10
            preference += a!=2 and rr[a]>=rr[1-a]-1e-10
        totals.append(dict(loss=math.fsum(L)/n,coverage=auto/n,fn=miss/n1 if n1 else None,fp=fp/(n-n1) if n!=n1 else None,violation=risk/n,preferenceViolation=preference/n))
    return totals


def check_fixture(path):
    f = json.loads(path.read_text(encoding='utf-8'))
    c = f['config']; rows = list(replay(c,f['unit'],f['seeds']))
    h = 2166136261
    for _,x,a,obs,_ in rows:
        for v in [x,math.floor(a*1e9+.5),*(v for pair in obs for v in pair)]:
            h = ((h ^ v)*16777619)&MASK
    assert h==f['hash'], (h,f['hash'])
    near(math.fsum(r[4] for r in rows),f['sumPosterior'])
    changes = [t for t in range(1,len(rows)) if rows[t][2]!=rows[t-1][2] and (c['dynScenario']!='gradual' or rows[t-1][2]==0)]
    assert changes == f['changes']
    aa = [[int(v) for v in f['actions'][i:i+4]] for i in range(0,len(f['actions']),4)]
    assert len(aa)==len(rows)
    for p,q in zip(evaluate(c,rows,aa),f['summary']):
        for k,v in p.items(): near(v,q[k])
    return len(rows)


def check_record(c,r):
    rows = list(replay(c,r['unit'],r['seeds']))
    ev = r['events']
    assert len(rows)==len(ev)==c['steps']
    for (t,x,a,obs,p),e in zip(rows,ev):
        assert (t,x,obs)==(e['t'],e['x'],e['obs'])
        near(a,e['level']); near(p,e['oraclePosterior'])
        assert e['reveal']==t+max(1,c['delay'])
        assert e['released']==max(0,t-max(1,c['delay'])+1)
        rr=(c['b']*p,c['f']+(c['d']-c['f'])*p)
        for j,act in enumerate(e['actions']):
            expected=c['c'] if act==2 else c['b']*x if act==0 else c['d'] if x else c['f']
            near(expected,e['totalLosses'][j])
            assert e['riskViolation'][j]==int(act!=2 and rr[act]>c['c']+1e-10)
            assert e['preferenceViolation'][j]==int(act!=2 and rr[act]>=rr[1-act]-1e-10)
    for p,q in zip(evaluate(c,rows,[e['actions'] for e in ev]),r['summary']):
        for k,v in p.items(): near(v,q[k])
    # Independent replay of FIFO identifiers, not of policy optimization.
    from collections import deque
    W, delay = c['dynWindow'], max(1,c['delay'])
    histories = [deque(range(-2*W,0),maxlen=2*W) for _ in range(2)]
    def fingerprint(ids):
        h = 2166136261
        for t in ids:
            h = ((h ^ (t & MASK))*16777619)&MASK
        return dict(n=len(ids),first=ids[0] if ids else None,last=ids[-1] if ids else None,hash=h)
    updates = iter(r['updates'])
    for t in range(len(ev)):
        if t >= delay:
            histories[ev[t-delay]['x']].append(t-delay)
        if t % c['updateEvery'] == 0:
            u = next(updates)
            assert u['t']==t and u['released']==ev[t]['released']
            assert u['fitLast']==max(h[-1] for h in histories)
            assert u['fitInput']==[dict(uniform=fingerprint(list(h)[-W:]),ew=fingerprint(list(h))) for h in histories]
            for k in ('uniformESS','ewESS'):
                for v in u[k]: near(v,W)
    assert next(updates,None) is None
    for g in r['gates']:
        times=g['times']; assert len(times)==len(set(times))==c['dynGateN']
        assert all(g['fitAt']<t<g['at'] and ev[t]['reveal']<=g['at'] for t in times)
        m,b=g['metrics'],g['bound']; level=c['alpha']/(4*c['dynGateAttempts'])
        aa=g['gateActions']
        assert len(aa)==len(times) and all(a in (0,1,2) for a in aa)
        xs=[ev[t]['x'] for t in times]; n=len(xs); n1=sum(xs); n0=n-n1
        miss=sum(x==1 and a==0 for x,a in zip(xs,aa))
        fp=sum(x==0 and a==1 for x,a in zip(xs,aa))
        losses=[c['c'] if a==2 else c['b']*x if a==0 else c['d'] if x else c['f'] for x,a in zip(xs,aa)]
        assert (m['n'],m['n0'],m['n1'])==(n,n0,n1)
        for k,v in dict(loss=math.fsum(losses)/n,coverage=sum(a!=2 for a in aa)/n,miss=miss/n,false=fp/n,fn=miss/n1 if n1 else None,fp=fp/n0 if n0 else None).items():
            near(m[k],v)
        h=lambda n:math.sqrt(math.log(1/level)/(2*n))
        near(b['loss'],m['loss']+max(c['b'],c['f'],c['d'],c['c'])*h(m['n']))
        near(b['coverage'],max(0,m['coverage']-h(m['n'])))
        near(b['fn'],min(1,m['fn']+h(m['n1'])) if m['n1'] else None)
        near(b['fp'],min(1,m['fp']+h(m['n0'])) if m['n0'] else None)
        assert g['accepted']==(b['loss']<=c['dynRiskMax'] and b['coverage']>=c['dynCoverageMin'] and b['fn'] is not None and b['fn']<=c['dynFNMax'] and b['fp'] is not None and b['fp']<=c['dynFPMax'])
    return len(rows)


def main():
    n=check_fixture(Path(__file__).with_name('dynamics_p2_fixture.json'))
    units=0; requests=0
    for path in sys.argv[1:]:
        with open(path,encoding='utf-8') as f:
            for line in f:
                z=json.loads(line); assert z['detail']=='full'
                for r in z['records']:
                    requests+=check_record(z['config'],r); units+=1
    print(json.dumps(dict(fixture_requests=n,full_units=units,full_requests=requests,scope='independent_stream_oracle_and_ledger_replay_not_policy_optimality',passed=True)))

if __name__=='__main__': main()
