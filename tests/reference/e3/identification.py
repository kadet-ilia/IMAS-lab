"""Check the exact-risk and threshold criteria on the archived protocols."""
import json
from pathlib import Path
from audit import load
from collections import Counter
def check(row,i,k):
    c=row['c']
    before={tuple(map(int,e)) for e in c['reveal'][:k]}
    for via in range(7):
        before|={(u,v) for u,x in before for y,v in before if x==y==via}
    pairs={tuple(sorted((a,b))) for a,(s,v) in enumerate(c['edges'])
      for b,(u,w) in enumerate(c['edges']) if s==0 and v==u and w!=0
       and (a,b) not in before and (b,a) not in before}
    b=row['curves'][i]
    assert (b['W']==0)==(not pairs)
    if i==1:assert all(tuple(map(int,x)) in pairs for x in row['M'])
    return len(pairs),int(b['status']=='unknown')
if __name__=='__main__':
    rows=load()
    results={}
    for i,k in enumerate([0,4,10,16,21]):
        vals=[check(row,i,k) for row in rows]
        results[k]=dict(exact=sum(n==0 for n,y in vals),thresholdOnly=sum(n>0 and y==0 for n,y in vals),unknown=sum(y for n,y in vals),required=sum(n for n,y in vals),ambiguousPairs=sum(n for n,y in vals if y))
    a=[(check(row,1,4)[0],len(row['M'])) for row in rows if row['M']]
    print(results,Counter(a),sum(n>m for n,m in a))
    assert json.loads(Path('identification.json').read_text('utf8')) == json.loads(json.dumps(results))
