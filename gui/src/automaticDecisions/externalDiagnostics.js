// Finite-cohort external diagnostics; no iid inference and no test fitting.
// For a conditional rate, unknown labels in numerator and denominator
// must be completed consistently. Bounds are attained by rowwise choices.
const sum=a=>a.reduce((s,v)=>s+v,0);
export function conditionalError(rows,x,action){
 const known=rows.filter(r=>r.x===x),e=known.filter(r=>r.action===action).length,n=known.length;
 const unknown=rows.filter(r=>r.x===null),u=unknown.filter(r=>r.action===action).length,v=unknown.length-u;
 const possible=n+u+v;
 if(!possible)return {low:null,high:null,known:null,knownN:n,possibleN:0,undefinedPossible:true};
 return {low:n+v?e/(n+v):1,high:n+u?(e+u)/(n+u):0,known:n?e/n:null,knownN:n,possibleN:possible,undefinedPossible:n===0};
}
export function selectiveScore(rows,score){
 let lo=0,hi=0,s=0,n=0;
 for(const r of rows){
  if(r.x===null){const a=score(r,0),b=score(r,1);lo+=Math.min(a,b);hi+=Math.max(a,b);}
  else{const a=score(r,r.x);lo+=a;hi+=a;s+=a;n++;}
 }
 return {low:lo/rows.length,high:hi/rows.length,known:n?s/n:null,knownN:n};
}
const clip=p=>Math.max(1e-12,Math.min(1-1e-12,p));
export function forecastScores(rows){
 const brier=selectiveScore(rows,(r,x)=>(r.p-x)**2),logLoss=selectiveScore(rows,(r,x)=>x?-Math.log(clip(r.p)):-Math.log1p(-clip(r.p)));
 const bins=Array.from({length:10},(_,i)=>({bin:i,N:0,knownN:0,positive:0,unknown:0,sum:0}));
 for(const r of rows){const a=bins[Math.min(9,Math.floor(r.p*10))];a.N++;a.sum+=r.p;if(r.x===null)a.unknown++;else{a.knownN++;a.positive+=r.x;}}
 let eceLow=0,eceHigh=0;
 const reliability=bins.filter(a=>a.N).map(a=>{
  const mean=a.sum/a.N,low=a.positive/a.N,high=(a.positive+a.unknown)/a.N;
  // Counts of positives are integer; nearest feasible count yields
  // the exact minimum realized absolute bin calibration error.
  const k=Math.max(a.positive,Math.min(a.positive+a.unknown,Math.round(a.sum)));
  const d0=Math.abs(k/a.N-mean),d1=Math.max(Math.abs(low-mean),Math.abs(high-mean));
  eceLow+=d0*a.N/rows.length;eceHigh+=d1*a.N/rows.length;
  return {bin:a.bin,N:a.N,knownN:a.knownN,mean,frequencyLow:low,frequencyHigh:high,frequencyKnown:a.knownN?a.positive/a.knownN:null};
 });
 return {brier,logLoss,reliability,eceLow,eceHigh};
}
export function externalDiagnostics(f,c,traces,loss){
 const test=f.rows.filter(r=>r.split==="test"),train=f.rows.filter(r=>r.split==="train"),N=test.length;
 const cohorts=new Map();test.forEach((r,i)=>{if(!cohorts.has(r.incident))cohorts.set(r.incident,[]);cohorts.get(r.incident).push(i);});
 // Preserve per-incident and per-policy results; macro weighting gives
 // equal influence to each capture/incident, not each flow.
 const incidents=[],macro=[],conditional=[],forecasts=[],agentResults=[];
 const policyBounds=(rows)=>selectiveScore(rows,(r,x)=>loss(c,r.action,x));
 for(const rows of traces){
  const policy=rows[0].policy,fnr=conditionalError(rows,1,0),fpr=conditionalError(rows,0,1);
  conditional.push({policy,fnrLow:fnr.low,fnrHigh:fnr.high,fnrKnown:fnr.known,fnrUndefinedPossible:fnr.undefinedPossible,fprLow:fpr.low,fprHigh:fpr.high,fprKnown:fpr.known,fprUndefinedPossible:fpr.undefinedPossible});
  const local=[];
  for(const [incident,indices] of cohorts){
   const subset=indices.map(i=>rows[i]),r=policyBounds(subset),positive=subset.filter(v=>v.x===1).length,unknown=subset.filter(v=>v.x===null).length;
   const v={incident,policy,N:subset.length,knownN:r.knownN,positive,priorLow:positive/subset.length,priorHigh:(positive+unknown)/subset.length,coverage:subset.filter(r=>r.action!==2).length/subset.length,lossLow:r.low,lossHigh:r.high,lossKnown:r.known};
   incidents.push(v);local.push(v);
  }
  macro.push({policy,incidents:local.length,lossLow:sum(local.map(v=>v.lossLow))/local.length,lossHigh:sum(local.map(v=>v.lossHigh))/local.length,coverage:sum(local.map(v=>v.coverage))/local.length});
 }
 // For interval policies the midpoint is only a diagnostic point
 // forecast, not an asserted posterior. The point policy uses its own
 // posterior; full escalation has no forecast.
 for(const rows of traces.slice(0,3)){
  const score=forecastScores(rows.map(r=>({...r,p:(r.lo+r.hi)/2})));
  forecasts.push({policy:rows[0].policy,...score});
 }
 const prior=test.filter(r=>r.x===1).length,unknown=test.filter(r=>r.x===null).length;
 const baseline=forecastScores(test.map(r=>({x:r.x,p:c.prior})));
 forecasts.push({policy:"Априорная частота обучения",...baseline});
 // Per-agent observed output: a missing observation is an escalation,
 // not a negative prediction. These are comparison policies, not sensors.
 for(let g=0;g<f.groups.length;g++)for(let j=0;j<f.groups[g];j++){
  const rows=test.map(r=>({x:r.x,action:r.agents[g][j]===null?2:r.agents[g][j]})),r=policyBounds(rows);
  agentResults.push({agent:f.agentIds[g][j],group:g+1,N,delivery:rows.filter(v=>v.action!==2).length/N,lossLow:r.low,lossHigh:r.high,lossKnown:r.known});
 }
 const classDelivery=[];
 for(const split of ["train","test"])for(const x of [0,1,null]){
  const rows=(split==="train"?train:test).filter(r=>r.x===x);if(!rows.length)continue;
  for(let g=0;g<f.groups.length;g++)classDelivery.push({split,x:x===null?"unknown":x,group:g+1,N:rows.length,delivery:sum(rows.map(r=>r.agents[g].filter(v=>v!==null).length))/(rows.length*f.groups[g])});
 }
 // Paired contrasts on the same row and same completed label, then
 // macro-average across incidents; not a difference of marginal bounds.
 const pairedMacro=[];
 for(let k=1;k<traces.length;k++){
  const local=[];
  for(const indices of cohorts.values()){
   const r=selectiveScore(indices.map(i=>({x:test[i].x,a:traces[0][i].action,b:traces[k][i].action})),(r,x)=>loss(c,r.b,x)-loss(c,r.a,x));
   local.push(r);
  }
  pairedMacro.push({baseline:traces[k][0].policy,candidate:traces[0][0].policy,incidents:local.length,gainLow:sum(local.map(r=>r.low))/local.length,gainHigh:sum(local.map(r=>r.high))/local.length});
 }
 return {trainIncidents:new Set(train.map(r=>r.incident)).size,testIncidents:cohorts.size,prior:{train:c.prior,testLow:prior/N,testHigh:(prior+unknown)/N,testKnown:N===unknown?null:prior/(N-unknown)},conditional,incidents,macro,pairedMacro,forecasts,agentResults,classDelivery,warning:"Описательные границы конечной когорты; условные частоты определены только при ненулевом знаменателе. Инциденты не считаются независимыми случайными повторностями. Середина интервала — диагностический прогноз, не гарантированная вероятность. LogLoss ограничивает прогноз 10⁻¹² для численной устойчивости."};
}
