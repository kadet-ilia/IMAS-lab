// P0: presentation contract. No new stochastic estimates or confidence claims.
import {lawsExt,l1Radius,boxRadiusExt,wasserRadius,klRadius,momentRadius} from "./extendedModel.js";
const finite=v=>Number.isFinite(v)?v:null;
const clip=(v,max)=>Math.max(0,Math.min(max,v));
const cap=s=>s[0].toUpperCase()+s.slice(1);
export const MC_METRICS=["coverage","loss","miss","false","fn","fp"];
export const MC_LABELS={coverage:"Доля автоматических решений",loss:"Ожидаемые потери (усл. ед. / запрос)",miss:"Безусловная масса FN",false:"Безусловная масса FP",fn:"Условная вероятность FN | X=1",fp:"Условная вероятность FP | X=0"};
export function normalizeMCRow(row,prior,variant){
 const out={...row,N:row.N??row.n??null,decisionMethod:row.method??6,algorithm:row.policy??(variant==="classic"?"Прямой MC":"Стандартный / адаптивный MC")};
 const conditional=variant==="multiRare";
 if(conditional&&Number.isFinite(row.abstainSE))out.coverageSE=row.abstainSE;
 for(const [mass,rate,p] of [["miss","fn",prior],["false","fp",1-prior]]){
  const valid=Number.isFinite(prior)&&prior>=0&&prior<=1&&Number.isFinite(p)&&p>0&&p<=1;
  const src=conditional?rate:mass,dst=conditional?mass:rate;
  const factor=conditional?p:1/p,physical=conditional?p:1;
  for(const suffix of ["","Low","High","SE"]){
   const v=finite(row[src+suffix]);
   out[dst+suffix]=valid&&v!==null?(suffix==="Low"||suffix==="High"?clip(v*factor,physical):v*factor):null;
  }
  const exact=finite(row["exact"+cap(src)]);
  out["exact"+cap(dst)]=valid&&exact!==null?exact*factor:null;
 }
 return out;
}
export function classicMCRow(result,method){
 if(!result||!result.n)return null;
 const row={method,rep:0,N:result.n};
 for(const v of result.checkpoints.filter(v=>v.n===result.n&&v.method===method)){
  row[v.metric]=v.estimate;row[v.metric+"Low"]=v.lower;row[v.metric+"High"]=v.upper;row[v.metric+"SE"]=v.SE??null;row["exact"+cap(v.metric)]=v.exact;
 }
 return normalizeMCRow(row,result.config.prior,"classic");
}
export function mcKey(row){return JSON.stringify([row.decisionMethod,row.algorithm]);}
export function selectMCRows(rows,key,rep){
 return rows.filter(r=>mcKey(r)===key&&(rep==="all"||String(r.rep)===String(rep)));
}
export function summarizeMCRows(rows){
 if(!rows.length)return null;
 if(rows.length===1)return rows[0];
 if(new Set(rows.map(mcKey)).size!==1||new Set(rows.map(r=>r.rep)).size!==rows.length)throw Error("Несовместимый контекст MC");
 const out={decisionMethod:rows[0].decisionMethod,algorithm:rows[0].algorithm,reps:rows.length};
 for(const k of MC_METRICS.flatMap(k=>[k,"exact"+cap(k)])){
  out[k]=rows.every(r=>Number.isFinite(r[k]))?rows.reduce((s,r)=>s+r[k],0)/rows.length:null;
 }
 return out;
}
// Diagnostic inclusion of the known synthetic full-count TEST law in the
// chosen calibration family. This is not a test of the observation mask or
// independence, and does not establish a certificate for operational data.
export function calibrationDiagnostic(c,counts,law="test"){
 if(!c||!counts)return null;
 const q=lawsExt(c)[law];
 if(!q)return null;
 if(!["l1","box","wasserstein","kl","moments"].includes(c.family))return null;
 return q.every((row,x)=>row.every((a,g)=>{
  const n=c.groups[g],h=counts[x]?.[g],M=h?.reduce((s,v)=>s+v,0);
  if(!M||h.length!==a.length)return false;
  const d=h.map((v,j)=>v/M-a[j]),eps=1e-12;
  if(c.family==="l1")return d.reduce((s,v)=>s+Math.abs(v),0)<=l1Radius(c,n,M)+eps;
  if(c.family==="box")return Math.max(...d.map(Math.abs))<=boxRadiusExt(c,M)+eps;
  if(c.family==="wasserstein"){let z=0,w=0;for(let j=0;j<n;j++){z+=d[j];w+=Math.abs(z)/n;}return w<=wasserRadius(c,M)+eps;}
  if(c.family==="kl"){const k=h.reduce((s,v,j)=>v===0?s:a[j]===0?Infinity:s+v/M*Math.log(v/M/a[j]),0);return k<=klRadius(c,n,M)+eps;}
  return [1,2].every(k=>Math.abs(d.reduce((s,v,j)=>s+v*(j/n)**k,0))<=momentRadius(c,M)+eps);
 }));
}
export function mcStatus(c,record,row,variant){
 if(!record||!row)return {assumptions:null,calibration:null,certificate:"Не оценён",precision:"Нет результатов"};
 const assumptions=variant==="classic"?record.assumptionsValid:(record.nominalAssumptions??(c.stress==="none"||c.eta===0));
 const calibration=variant==="classic"?record.calibrationIncluded:calibrationDiagnostic(record.appliedModel??c,record.counts,"cal");
 const testLaw=variant==="classic"?record.testLawIncluded??null:calibrationDiagnostic(record.appliedModel??c,record.counts,"test");
 const certificate=row.decisionMethod!==6?"Не заявляется для M7":assumptions===false||calibration===false||testLaw===false?"Предпосылки / доверительное событие не выполнены":assumptions===true&&calibration===true&&testLaw===true?"Условия синтетического контроля выполнены; MC не выдаёт сертификат":"Применимость не установлена";
 const precision=variant==="standard"&&c.mcTolerance>0?(record.achieved===true?"Достигнута по четырём исходным метрикам обеих политик":record.achieved===false?"Не достигнута":"Не оценена"):reportPrecision(c,row,variant);
 const checks=MC_METRICS.flatMap(k=>{const e=row["exact"+cap(k)],lo=row[k+"Low"],hi=row[k+"High"];return [e,lo,hi].every(Number.isFinite)?[lo-1e-10<=e&&e<=hi+1e-10]:[];});
 return {assumptions,calibration,testLaw,certificate,precision,exactAgreement:checks.length?checks.every(Boolean):null};
}

// Fixed-N reporting threshold; never changes the stopping rule or the interval family.
export function reportPrecision(c,row,variant){
 const tol=c?.mcTolerance;
 if(tol===undefined||tol===0)return "Не задан порог статистической точности";
 if(!Number.isFinite(tol)||tol<0||tol>1)return "Некорректный порог статистической точности";
 const L=Math.max(c.b,c.f,c.d,c.c),keys=variant==="multiRare"?["coverage","loss","fn","fp"]:["coverage","loss","miss","false"];
 if(!(L>0)||!row||!keys.every(k=>[row[k],row[k+"Low"],row[k+"High"]].every(Number.isFinite)))return "Не оценена";
 const radius=Math.max(...keys.map(k=>Math.max(Math.abs(row[k]-row[k+"Low"]),Math.abs(row[k+"High"]-row[k]))/(k==="loss"?L:1)));
 return radius<=tol?"Достигнута по четырём исходным метрикам (фиксированный N)":"Не достигнута по четырём исходным метрикам (фиксированный N)";
}
