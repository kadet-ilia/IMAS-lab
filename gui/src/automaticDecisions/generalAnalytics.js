import {studentCritical} from "./statistics.js";
import {sameRepeatIds} from "./a1Correctness.js";
const finite=Number.isFinite;
export const FRACTION_METRICS=new Set(["coverage","miss","false","escalation","correct_auto","error_given_auto","miss_given_threat","false_given_no_threat","width","posterior_mass","risk_violation_mass","lower","lower_tight","nominal"]);
const LOW=new Set(["loss","miss","false","error_given_auto","miss_given_threat","false_given_no_threat","risk_violation_mass"]);
const HIGH=new Set(["coverage","correct_auto","posterior_mass"]);
export const DECISIONS=[["true_negative","Верное наблюдение","#4979b8"],["true_positive","Верное реагирование","#159477"],["miss","Пропуск угрозы","#bf4850"],["false","Ложное реагирование","#d68a36"],["escalation","Передача оператору","#8795a7"]];
export function scopedRows(result,active,{allScenarios=false,allPoints=false,allReps=false}={}){
 return (result?.raw?.[active.series]||[]).filter(r=>(allScenarios||r.scenario===active.scenario)&&(allPoints||!active.pointKey||r[active.pointKey]===active.point)&&(allReps||active.rep===null||r.rep===active.rep));
}
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const q=(a,p)=>{const i=(a.length-1)*p,j=Math.floor(i);return a[j]+(a[Math.min(j+1,a.length-1)]-a[j])*(i-j);};
export function distribution(values,alpha=.05){
 const a=values.filter(finite).sort((a,b)=>a-b),n=a.length;if(!n)return null;
 const average=mean(a),sd=n>1?Math.sqrt(a.reduce((s,v)=>s+(v-average)**2,0)/(n-1)):null,half=sd===null?null:studentCritical(alpha,n-1)*sd/Math.sqrt(n);
 return {n,mean:average,min:a[0],q1:q(a,.25),median:q(a,.5),q3:q(a,.75),max:a[n-1],sd,lower:half===null?null:average-half,upper:half===null?null:average+half};
}
export function methodDistributions(rows,metric,alpha){
 return [...new Set(rows.map(r=>r.method).filter(finite))].sort((a,b)=>a-b).map(method=>({method,...distribution(rows.filter(r=>r.method===method).map(r=>r[metric]),alpha)})).filter(r=>r.n);
}
export function pointDistributions(rows,axis,metric,alpha){
 return [...new Set(rows.map(r=>r[axis]).filter(finite))].sort((a,b)=>a-b).flatMap(point=>methodDistributions(rows.filter(r=>r[axis]===point),metric,alpha).map(r=>({...r,point})));
}
export function decisionBreakdown(row){
 if(!row||!finite(row.coverage)||row.coverage<0||row.coverage>1||!DECISIONS.every(([k])=>finite(row[k])&&row[k]>=-1e-10))return null;
 const parts=DECISIONS.map(([key,label,color])=>({key,label,color,value:Math.max(0,row[key])}));
 if(Math.abs(parts.reduce((s,p)=>s+p.value,0)-1)>1e-8||Math.abs(parts.slice(0,4).reduce((s,p)=>s+p.value,0)-row.coverage)>1e-8)return null;
 return parts;
}
export function lossBreakdown(row,c,cost=c.c){
 if(!decisionBreakdown(row)||!finite(row.loss)||![c.b,c.f,c.d,cost].every(v=>finite(v)&&v>=0))return null;
 const parts=[["miss","Пропуск угрозы",c.b,"#bf4850"],["false","Ложное реагирование",c.f,"#d68a36"],["true_positive","Верное реагирование",c.d,"#159477"],["escalation","Передача оператору",cost,"#8795a7"]].map(([key,label,price,color])=>({key,label,color,value:row[key]*price}));
 return Math.abs(parts.reduce((s,p)=>s+p.value,0)-row.loss)<=1e-8*Math.max(1,row.loss)?parts:null;
}
export function paretoRows(raw,summary,target,complete=true){
 const signatures=new Map();
 for(const r of raw){if(!signatures.has(r.method))signatures.set(r.method,[]);signatures.get(r.method).push(r.rep);}
 const rows=summary.filter(r=>finite(r.method)&&finite(r.coverage)&&finite(r.loss)).map(r=>({method:r.method,coverage:r.coverage,loss:r.loss,oracle:r.method===10,targetMet:r.coverage>=target,reps:(signatures.get(r.method)||[]).slice().sort((a,b)=>a-b)}));
 const eligible=rows.filter(r=>!r.oracle),signature=eligible[0]?.reps??[];
 const scopes=new Set(raw.map(r=>JSON.stringify([r.scenario??null,r.cost??null,r.n??null])));
 const rawMethods=new Set(raw.filter(r=>r.method!==10).map(r=>r.method));
 const comparable=complete&&eligible.length>0&&scopes.size===1&&rawMethods.size===eligible.length&&new Set(eligible.map(r=>r.method)).size===eligible.length&&eligible.every(r=>rawMethods.has(r.method)&&r.coverage>=0&&r.coverage<=1&&r.loss>=0&&sameRepeatIds(r.reps,signature))&&raw.every(r=>finite(r.coverage)&&finite(r.loss));
 return {comparable,points:rows.map(r=>({...r,frontier:comparable&&!r.oracle&&!eligible.some(p=>p.coverage>=r.coverage-1e-12&&p.loss<=r.loss+1e-12&&(p.coverage>r.coverage+1e-12||p.loss<r.loss-1e-12))}))};
}
export function heatScore(values,value,metric){
 const a=values.filter(finite);if(!finite(value)||!a.length)return null;
 const lo=Math.min(...a),hi=Math.max(...a),direction=LOW.has(metric)?-1:HIGH.has(metric)?1:0;
 if(hi-lo<1e-15)return {score:.5,direction};
 const t=(value-lo)/(hi-lo);return {score:direction<0?1-t:t,direction};
}
