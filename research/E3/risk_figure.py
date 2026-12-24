"""Figure 5. All 84 Monte Carlo estimates from risk.mjs."""
import os
from pathlib import Path
os.chdir(Path(__file__).resolve().parent / "results")
Path("local").mkdir(exist_ok=True)
import json
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
plt.rcParams.update({'font.family':'DejaVu Serif','font.size':10})
series=json.loads(Path('risk-sync.json').read_text(encoding='utf8'))
fig,ax=plt.subplots(figsize=(7.1,3.8),layout='constrained')
for group,marker,color in zip(series['requirements'],'os^D',['#174666','#007364','#955206','#842651']):
    rows=[r for r in series['rows'] if r['scenario']==group['scenario']]
    ax.plot([r['defense']*100 for r in rows],[r['riskUpper']*100 for r in rows],
            marker=marker,ms=4,lw=1.5,color=color,label=group['scenario'])
    ax.scatter(group['minimum']*100,group['upper']*100,s=88,facecolors='none',edgecolors='black',zorder=5)
ax.axhline(10,ls='--',color='#303030',lw=1)
ax.text(3,12,'Порог риска 10 %')
ax.set(xticks=range(0,101,10),yticks=range(0,101,20),xlim=(-1,101),ylim=(-2,102),
       ylabel='Верхняя граница риска, %',xlabel='Снижение вероятности передачи искажения η, %')
ax.grid(alpha=.21)
ax.spines[['top','right']].set_visible(False)
ax.legend(loc='lower center',bbox_to_anchor=(.5,1.01),ncol=2,frameon=False,fontsize=9)
fig.savefig('local/risk-curve.png',dpi=340)
