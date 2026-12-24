import os
from pathlib import Path
os.chdir(Path(__file__).resolve().parent / "results")
Path("local").mkdir(exist_ok=True)
from records import load,read,json
import numpy as np
import csv
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
cfg=read(Path(__file__).resolve().with_name('protocol.json'))
r=load()
rng=np.random.default_rng(cfg['bootstrapSeed'])
def avg(seq):
    a=list(seq)
    return float(np.mean(a)) if a else None
gain=np.array([x['gain'] for x in r]).reshape(4,-1)
boot=np.mean([rng.choice(x,size=(cfg['resamples'],len(x))).mean(axis=1) for x in gain],axis=0)
dev=np.array([x['g'] for x in read('development.json')]).reshape(4,-1)
noise=np.mean([rng.choice(x-x.mean(),size=(10000,128)).mean(axis=1) for x in dev],axis=0)
summary=dict(mean=gain.mean(),ci=np.percentile(boot,[2.5,97.5]).tolist(),power=avg(noise+7>5+np.percentile(noise,97.5)),sd=dev.std(axis=1,ddof=1).tolist(),improved=int((gain>0).sum()))
def group(rows):
    info=[x for x in rows if x['curves'][1]['status']=='unknown']
    return dict(n=len(rows),gain=avg(x['gain'] for x in rows),info=len(info),
     C=avg(len(x['C']) for x in info),M=avg(len(x['M']) for x in info),
     saving=avg(1-len(x['M'])/len(x['C']) for x in info),strict=sum(len(x['M'])<len(x['C']) for x in info),
     random=avg(x['rand'] for x in info),allSaving=sum(1-len(x['M'])/len(x['C']) for x in info)/len(rows))
summary['groups']={r[i]['c']['family']:group(r[i:i+128]) for i in range(0,512,128)}
summary['all']=group(r)
curve=[]
for i,q in enumerate(cfg['q']):
    z=[x['curves'][i] for x in r]
    curve.append(dict(q=q,direct=int(q*21),known=avg(x['known'][i] for x in r),
     L=avg(b['L'] for b in z),H=avg(b['H'] for b in z),W=avg(b['W'] for b in z),
     unknown=sum(b['status']=='unknown' for b in z),
     meanWorst=avg(max(b['mean']-b['L'],b['H']-b['mean']) for b in z),
     midWorst=avg(b['W']/2 for b in z)))
summary['curve']=curve
summary['syncMAE']=avg(abs(x['truth']-x['sync']) for x in r)
summary['firstKnown']=avg(next(k for k,b in zip([0,4,10,16,21],x['curves']) if b['status']!='unknown') for x in r)
summary['costMs']=np.sum([x['ms'] for x in r],axis=0).tolist()
summary['maxRSS']=max(x['rss'] for x in r)
summary['thresholdM']=[avg(len(x['thresholds'][j]) for x in r) for j in range(3)]
summary['variants']={}
for key in r[0]['variants']:
    a=[x['variants'][key] for x in r]
    v=dict(W=avg(b['W'] for b in a),unknown=sum(b['status']=='unknown' for b in a),M=avg(len(b['M']) for b in a))
    if 'delta' in a[0]:
        v.update(paired=avg(b['delta']['W'] for b in a),separate=avg(b['delta']['hi']-b['delta']['lo'] for b in a),
          resolved=[sum(b['delta']['map'][j]['resolved'] for b in a) for j in range(3)])
    summary['variants'][key]=v
with open('observations.csv','w',newline='') as f:
    w=csv.writer(f)
    w.writerow(['protocol','direct','known','L','H','W','orders','status','truth','gainPP','M_at4'])
    for x in r:
        for i,b in enumerate(x['curves']):
            w.writerow([x['c']['id'],curve[i]['direct'],x['known'][i],b['L'],b['H'],b['W'],b['total'],b['status'],x['truth'],x['gain'],' '.join(x['M'])])
fig,axs=plt.subplots(1,2,figsize=(10,4),layout='constrained')
for ax,key,title,scale in zip(axs,['W','unknown'],['Средняя ширина интервала, п.п.','Неоднозначные протоколы, %'],[100,100/512]):
    y=[b[key]*scale for b in curve]
    ax.bar(range(5),y,color=['#304963','#007f79','#007f79','#007f79','#007f79'],width=.63)
    ax.set_xticks(range(5),['0','4','10','16','21'])
    ax.set_xlabel('Число прямых сравнений из 21')
    ax.set_title(title,pad=15)
    ax.spines[['top','right']].set_visible(False)
    ax.set_ylim(0,max(y)*1.17)
    for i,z in enumerate(y):ax.text(i,z+max(y)*.025,f'{z:.2f}'.replace('.',','),ha='center')
fig.savefig('local/figure1.png',dpi=220)
fig.savefig('local/figure1.pdf')


# Sensitivity to re-use of the same labelled topology within families.
from collections import defaultdict
rng=np.random.default_rng(cfg["bootstrapSeed"])
def cluster(rows):
    by=defaultdict(list)
    for x in rows:by[tuple(sorted(map(tuple,x["c"]["edges"])))].append(x["gain"])
    idx=rng.integers(len(by),size=(10000,len(by)))
    return np.array([sum(v) for v in by.values()])[idx].sum(1)/np.array([len(v) for v in by.values()])[idx].sum(1)
sensitivity=np.mean([cluster(r[i:i+128]) for i in range(0,512,128)],axis=0)
summary["clusterCI"]=np.percentile(sensitivity,[2.5,97.5]).tolist()
print(summary["clusterCI"])
target=read("targeted.json")
stress=read("stress.json")
fig,axs=plt.subplots(1,2,figsize=(10,4),layout="constrained")
for ax,seq,k in zip(axs,[target,stress["k4"]],[3,4]):
    y=[avg(x["history"][j]["W"] for x in seq)*100 for j in range(4)]
    ax.plot([1,2,3,4],y,"o-",color="#007f79",linewidth=2,label="Целевой выбор")
    ax.scatter([4],[avg(x["random"] for x in seq)*100],color="#b74920",s=60,marker="D",label="Случайный выбор")
    ax.set_xticks([1,2,3,4])
    ax.set_ylim(-1,20)
    ax.set_title(f"Критический охват K = {k}")
    ax.set_xlabel("Число прямых сравнений")
    ax.spines[["top","right"]].set_visible(False)
    ax.legend(loc="upper left",frameon=False,fontsize=9)
    for j,z in enumerate(y):ax.text(j+1,z+1,f"{z:.2f}".replace(".",","),ha="center")
axs[0].set_ylabel("Средняя ширина интервала, п.п.")
fig.savefig("local/figure2.pdf")
fig.savefig("local/figure2.png",dpi=220)
Path("summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
