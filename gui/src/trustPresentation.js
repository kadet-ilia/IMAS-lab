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

/** Adaptive relative-axis ticks anchored at the exact unit reference. */
export function decisionTicks(domain,targetCount=7){
 const [min,max]=domain;
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>1||max<1||min>max)return [];
 if(min===max)return [1];
 const count=Number.isFinite(targetCount)?Math.max(2,Math.min(12,Math.round(targetCount))):7;
 const rawStep=(max-min)/(count-1);
 if(!Number.isFinite(rawStep)||rawStep<=0)return [1];
 const magnitude=10**Math.floor(Math.log10(rawStep));
 if(!Number.isFinite(magnitude)||magnitude===0)return [1];
 const step=([1,2,2.5,5,10].find(v=>v*magnitude>=rawStep)??10)*magnitude;
 if(!Number.isFinite(step)||step<=0)return [1];
 const first=Math.ceil((min-1)/step),last=Math.floor((max-1)/step);
 const ticks=[];
 for(let k=first;k<=last;k++){
  const value=k===0?1:1+k*step;
  const rounded=Number(value.toPrecision(15));
  const tick=rounded>=min&&rounded<=max?rounded:value;
  if(tick>=min&&tick<=max&&tick> (ticks.at(-1)??-Infinity))ticks.push(tick);
 }
 return ticks;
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
 * Do not call for a zero reference; the UI reports that the relative scale is undefined.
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
