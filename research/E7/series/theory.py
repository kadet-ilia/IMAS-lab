from pathlib import Path
import math as m, json, statistics as st
d=Path(__file__).parent
rows=json.loads((d/'states.json').read_text())
assert len(rows)==1920
errors=[0,0]
def lower(n,total):
    lo,hi=0,1
    terms=[(m.exp(l*total),m.expm1(l)) for l in [.25,.5,1,1.5,2,3,4]]
    for i in range(60):
        x=(lo+hi)/2
        if m.fsum(k/(1+x*h)**n for k,h in terms)>=1680*7:lo=x
        else:hi=x
    return lo
for j,n,logE,L in rows:
    size=[9,13,20][j%3]
    b=.9*(size-4)/size
    obs=[((t*17+j*7)%23)/22 for t in range(1,n+1)]
    terms=[]
    for r in [.05,.25,.5,.75]:
        prod=1.
        for x in reversed(obs):
            prod*=1+(1-r)*(b-x)/(1-b)
            terms.append(prod)
    direct=m.log((160-n+m.fsum(terms)/4)/160)
    inv=lower(n,sum(1-.3*x for x in obs))
    errors=[max(errors[0],abs(direct-logE)),max(errors[1],abs(inv-L))]
cases=fail=0
for size in [9,13,20]:
    for k in range(size+1):
        for s in range(k+1):
            cases+=1
            median=st.median([1]*s+[0]*(size-s)) if k>=9 else 0
            beta=.9*(size-4)/size
            gain=all(1+(1-r)*(beta-(s+size-k)/size)/(1-beta)>1+1e-12 for r in [.05,.25,.5,.75])
            fail+=int(gain!=(10*(k-s)>size+36) or (median>=.5 and k<max(9,m.ceil(size/2))))
result=dict(states=len(rows),maxLogError=errors[0],maxLowerError=errors[1],l17=lower(17,17),l18=lower(18,18),ideal=next(i for i in range(5,161) if lower(i,i)>=.6),cases=cases,failures=fail)
print(result)
(d/'theory.json').write_text(json.dumps(result,indent=2))
