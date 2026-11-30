// NSGA-II for bounded partitions: deterministic nondominated sorting,
// normalized crowding, binary tournament, elitist environmental selection.
// The caller owns the discovery-only objective and the independent final fit.
const canonical=p=>p.map(g=>g.slice().sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0]),key=p=>JSON.stringify(canonical(p));
const dominates=(a,b)=>a.every((v,i)=>v<=b[i])&&a.some((v,i)=>v<b[i]);
export function rankPopulation(pop){
 const n=pop.length,beats=Array.from({length:n},()=>[]),count=Array(n).fill(0),fronts=[[]];
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  if(dominates(pop[i].values,pop[j].values)){beats[i].push(j);count[j]++;}
  else if(dominates(pop[j].values,pop[i].values)){beats[j].push(i);count[i]++;}
 }
 for(let i=0;i<n;i++)if(!count[i])fronts[0].push(i);
 for(let k=0;k<fronts.length;k++){
  const F=fronts[k],next=[];for(const i of F){pop[i].rank=k;pop[i].crowding=0;for(const j of beats[i])if(--count[j]===0)next.push(j);}
  for(let d=0;d<pop[0].values.length;d++){
   const ix=F.slice().sort((a,b)=>pop[a].values[d]-pop[b].values[d]||pop[a].key.localeCompare(pop[b].key));
   const span=pop[ix.at(-1)].values[d]-pop[ix[0]].values[d];if(span===0)continue;
   pop[ix[0]].crowding=Infinity;pop[ix.at(-1)].crowding=Infinity;
   for(let j=1;j<ix.length-1;j++)pop[ix[j]].crowding+=(pop[ix[j+1]].values[d]-pop[ix[j-1]].values[d])/span;
  }if(next.length)fronts.push(next);
 }return pop;
}
const order=(a,b)=>a.rank-b.rank||(a.crowding===b.crowding?0:a.crowding>b.crowding?-1:1)||a.key.localeCompare(b.key);
function crossover(a,b,r){
 const kept=a.filter(()=>r()<.5).map(g=>g.slice()),used=new Set(kept.flat());
 return canonical(kept.concat(b.map(g=>g.filter(j=>!used.has(j))).filter(g=>g.length)));
}
function randomPartition(N,max,r){
 const ids=Array.from({length:N},(_,i)=>i),out=[];
 for(let i=N-1;i>0;i--){const j=Math.floor(r()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
 for(const id of ids){const options=out.filter(g=>g.length<max),j=Math.floor(r()*(options.length+1));if(j===options.length)out.push([id]);else options[j].push(id);}
 return canonical(out);
}
export function evolvePartitions({N,max,seeds,population,generations,budget,mutation,rng,neighbours,objective}){
 const archive=new Map(),history=[],pick=a=>a[Math.floor(rng()*a.length)];
 function evaluate(p){
  p=canonical(p);const k=key(p);if(archive.has(k))return archive.get(k);
  if(archive.size>=budget)return null;
  const flat=p.flat().sort((a,b)=>a-b);
  if(flat.length!==N||flat.some((v,i)=>v!==i)||p.some(g=>!g.length||g.length>max))throw Error("Недопустимый генотип разбиения");
  const values=objective(p);if(values.some(v=>!Number.isFinite(v)))throw Error("Некорректная цель эволюционного поиска");
  const v={p,key:k,values,rank:0,crowding:0};archive.set(k,v);return v;
 }
 seeds.forEach(evaluate);
 for(let i=0;i<population*20&&archive.size<population&&archive.size<budget;i++)evaluate(randomPartition(N,max,rng));
 let pop=rankPopulation([...archive.values()]).sort(order).slice(0,population);
 for(let gen=0;gen<generations&&archive.size<budget;gen++){
  rankPopulation(pop);const tournament=()=>{const a=pick(pop),b=pick(pop);return order(a,b)<=0?a:b;},offspring=new Map();
  const before=archive.size;
  for(let i=0;i<population*20&&offspring.size<population&&archive.size<budget;i++){
   let p=crossover(tournament().p,tournament().p,rng);
   if(rng()<mutation){const a=neighbours(p,max);if(a.length)p=pick(a);}
   if(i%7===6)p=randomPartition(N,max,rng);
   const v=evaluate(p);if(v&&!pop.some(w=>w.key===v.key))offspring.set(v.key,v);
  }
  pop=rankPopulation([...pop,...offspring.values()]).sort(order).slice(0,population);
  history.push({generation:gen+1,evaluated:archive.size,newCandidates:archive.size-before,front:pop.filter(v=>v.rank===0).length});
  if(archive.size===before)break;
 }
 // Archive rather than only the last generation is retained for final
 // independent evaluation; no selection on calibration or test outcomes.
 return {partitions:[...archive.values()].map(v=>v.p),history,evaluated:archive.size};
}
