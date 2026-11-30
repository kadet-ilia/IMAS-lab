// Joint observed-law calibration, no conditional group independence.
// Fixed alphabet and stationary iid labelled training. User-specified
// class-conditional TV shift and prior shift enlarge the fitted region.
import {groupGeometry,point} from "./extendedModel.js";
import {jointIndex} from "./jointCalibration.js";
import {observedTables} from "./observedCalibration.js";
const clip=v=>Math.min(1,Math.max(0,v)),prod=a=>a.reduce((s,v)=>s*v,1);
export function fitObservedJoint(groups,rows,alpha,tv=0,priorShift=0,method="hoeffding"){
 if(!Number.isFinite(tv)||tv<0||tv>1||!Number.isFinite(priorShift)||priorShift<0||priorShift>1)throw Error("Радиусы сдвига должны быть в [0,1]");
 const shape=groups.map(n=>groupGeometry(n).pairs.length),K=prod(shape);
 if(K>5000)throw Error("Совместный наблюдаемый закон: до 5000 категорий; уменьшите число или размеры групп");
 const counts=[Array(K).fill(0),Array(K).fill(0)];
 for(const row of rows){
  const ix=row.agents.map(a=>{let m=0,k=0;for(const v of a)if(v!==null){m++;k+=v;}return m*(m+1)/2+k;});
  counts[row.x][jointIndex(shape,ix)]++;
 }
 const T=observedTables(counts.map(a=>[a]),alpha,method),priorBounds=[clip(T.priorBounds[0]-priorShift),clip(T.priorBounds[1]+priorShift)];
 // Any singleton probability moves by at most TV. These are outer
 // projected intervals, not a reconstruction of the entire shifted law.
 const low=T.low.map(a=>[a[0].map(v=>clip(v-tv))]),high=T.high.map(a=>[a[0].map(v=>clip(v+tv))]);
 return {shape,K,counts,base:T,low,high,priorBounds,tv,priorShift};
}
export function jointObservedPoint(c,T,ix){
 const j=jointIndex(T.shape,ix),lo=point({...c,prior:T.priorBounds[0]},T,[j])[0],hi=point({...c,prior:T.priorBounds[1]},T,[j])[1];
 return lo<=hi?[lo,hi]:[0,1];
}
