// Presentation-only helpers. No changes to the E1 mathematical model.
export function decisionDomain(rows,methods,{showTolerance=false,hasBands=false,bandMode="none",bandMethod="proposed_robust"}={}){
 const keys=["truth",...methods];
 if(showTolerance)keys.push("tolerance_band");
 if(hasBands){
  if(["sigma","both"].includes(bandMode))keys.push(bandMethod+"_band1",bandMethod+"_band2");
  if(["quantile","both"].includes(bandMode))keys.push(bandMethod+"_band50",bandMethod+"_band90");
 }
 let lo=Infinity,hi=-Infinity;
 for(const row of rows)for(const key of keys){
  const value=row[key];
  for(const v of Array.isArray(value)?value:[value])if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v);}
 }
 if(!Number.isFinite(lo))return [-1,1];
 const padding=hi>lo?(hi-lo)*.05:Math.max(.05,Math.abs(lo)*.05);
 return [lo-padding,hi+padding];
}
export function nearestSnapshotIndex(steps,tick){
 if(!steps.length)return -1;
 let best=0;
 for(let i=1;i<steps.length;i++)if(Math.abs(steps[i]-tick)<Math.abs(steps[best]-tick))best=i;
 return best;
}
export function nextSnapshot(steps,tick){
 return steps.find(step=>step>tick)??null;
}
export function stateAxisLabels(columns,maxLabels=9){
 const n=columns.length;if(!n)return [];
 const count=Math.max(1,Math.min(n,maxLabels));
 if(count===1)return [{index:0,step:columns[0].step}];
 return Array.from({length:count},(_,i)=>Math.round(i*(n-1)/(count-1))).map(index=>({index,step:columns[index].step}));
}
