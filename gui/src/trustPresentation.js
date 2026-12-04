// Presentation-only helpers. No changes to the E1 mathematical model.
export function decisionDomain(rows,methods,{showTolerance=false,hasBands=false,bandMode="none",bandMethod="proposed_robust"}={}){
 const keys=["truth",...methods];
 if(showTolerance)keys.push("tolerance_band");
 if(hasBands){
  if(bandMode!=="none")keys.push(bandMethod+"_mean");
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

/** Normalize only chart values. The signed reference is 1, including for x* < 0.
 * A negative divisor reverses interval endpoints; undefined observations remain null.
 * Do not call for a zero reference; the UI falls back to the original action units.
 */
export function relativeDecisionRow(row,methods){
 const ref=row.truth;
 if(!Number.isFinite(ref)||ref===0)return null;
 const divide=v=>{if(!Number.isFinite(v))return null;const ratio=v/ref;return Number.isFinite(ratio)?ratio:null;};
 const out={...row,truth:1};
 const keys=["tolerance_band",...methods.flatMap(m=>[m,m+"_mean",m+"_band1",m+"_band2",m+"_band50",m+"_band90"])];
 for(const key of keys){
  if(!(key in row))continue;
  const v=row[key];
  if(Array.isArray(v)){
   const scaled=v.map(divide);
   out[key]=scaled.length===2&&scaled.every(Number.isFinite)?scaled.sort((a,b)=>a-b):null;
  }else out[key]=divide(v);
 }
 return out;
}
