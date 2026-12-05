// A1-P1: view-only analytics. No new stochastic or operational guarantee.
import {sameRepeatIds,orderedInterval} from "./a1Correctness.js";
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
export function validMatrix(m){
 return Array.isArray(m)&&m.length===2&&m.every(r=>Array.isArray(r)&&r.length===3&&r.every(v=>Number.isFinite(v)&&v>=0));
}

export function lossComponents(c,m){
 if(!validMatrix(m)||![c?.b,c?.f,c?.d,c?.c].every(v=>Number.isFinite(v)&&v>=0))return null;
 const parts=[
  {key:"miss",name:"Пропуск угрозы",color:"#bf4850",value:c.b*m[1][0]},
  {key:"false",name:"Ложное реагирование",color:"#d68a36",value:c.f*m[0][1]},
  {key:"true_positive",name:"Правильное реагирование",color:"#159477",value:c.d*m[1][1]},
  {key:"escalation",name:"Эскалация",color:"#8795a7",value:c.c*(m[0][2]+m[1][2])}
 ];
 return parts.every(p=>Number.isFinite(p.value))?parts:null;
}

export function decisionLedger(m,c,{kind="estimate",expectedLoss=null,coverage=null,tolerance=1e-8}={}){
 if(!validMatrix(m)||!Number.isFinite(tolerance)||tolerance<0)return null;
 const total=m.flat().reduce((s,v)=>s+v,0),automatic=m[0][0]+m[0][1]+m[1][0]+m[1][1],parts=lossComponents(c,m);
 if(!Number.isFinite(total)||!parts)return null;
 const loss=parts.reduce((s,p)=>s+p.value,0),lossResidual=Number.isFinite(expectedLoss)?loss-expectedLoss:null,coverageResidual=Number.isFinite(coverage)?automatic-coverage:null;
 if(kind==="exact"&&(Math.abs(total-1)>tolerance||lossResidual!==null&&Math.abs(lossResidual)>tolerance*Math.max(1,Math.abs(expectedLoss))||coverageResidual!==null&&Math.abs(coverageResidual)>tolerance))return null;
 return {matrix:m.map(r=>r.slice()),total,automatic,parts,loss,lossResidual,coverageResidual,kind};
}

export function policyMatrix(config,row,record){
 if(!row||!record)return null;
 if(["alternatives","riskBounds"].includes(config.experiment)){
  const idx=record.summary?.findIndex(r=>r.policy===row.policy&&r.rep===row.rep)??-1,h=record.hist?.[idx],n=row.N;
  if(!validMatrix(h)||!h.flat().every(Number.isSafeInteger)||!Number.isSafeInteger(n)||n<=0||h.flat().reduce((s,v)=>s+v,0)!==n)return null;
  return {matrix:h.map(r=>r.map(v=>v/n)),counts:h,kind:"empirical"};
 }
 if(!["safeDecision","eventCertificates"].includes(config.experiment))return null;
 const p=record.appliedModel?.prior??config.prior;
 if(!Number.isFinite(p)||p<0||p>1||![row.fn,row.fp].every(v=>Number.isFinite(v)&&v>=0&&v<=1))return null;
 const e0=Number.isFinite(row.escalation0)?row.escalation0:Number.isFinite(row.endToEndFPWorst)?row.endToEndFPWorst-row.fp:null;
 const e1=Number.isFinite(row.escalation1)?row.escalation1:Number.isFinite(row.endToEndFNWorst)?row.endToEndFNWorst-row.fn:null;
 if(![e0,e1].every(v=>Number.isFinite(v)&&v>=-1e-10&&v<=1+1e-10)||row.fp+e0>1+1e-10||row.fn+e1>1+1e-10)return null;
 const m=[[(1-p)*Math.max(0,1-row.fp-e0),(1-p)*row.fp,(1-p)*Math.max(0,e0)],[p*row.fn,p*Math.max(0,1-row.fn-e1),p*Math.max(0,e1)]];
 return {matrix:m,counts:null,kind:"exact"};
}

export function signedMargin(bound,target,direction,enabled=true){
 if(!enabled||!Number.isFinite(bound)||!Number.isFinite(target)||!["upper","lower"].includes(direction))return null;
 return direction==="upper"?target-bound:bound-target;
}

export function policyRequirements(c,{errorOnly=false,joint=false}={}){
 return [
  {id:"fn",label:"FN | X=1",actual:"fn",bound:"fnUpper",target:c.safeFN,direction:"upper",prob:true},
  {id:"fp",label:"FP | X=0",actual:"fp",bound:"fpUpper",target:c.safeFP,direction:"upper",prob:true},
  ...(!errorOnly?[{id:"coverage",label:"Автоматизация",actual:"coverage",bound:"coverageLower",target:c.safeCoverage,direction:"lower",prob:true}]:[]),
  ...(joint?[
   {id:"endFN",label:"Сквозной FN",actual:"endFN",bound:"endFNUpper",target:c.jcEndFN,direction:"upper",prob:true},
   {id:"endFP",label:"Сквозной FP",actual:"endFP",bound:"endFPUpper",target:c.jcEndFP,direction:"upper",prob:true},
   {id:"failed",label:"Отказы",actual:"failed",bound:"failureUpper",target:c.jcFail,direction:"upper",prob:true},
   {id:"loss",label:"Совокупные потери",actual:"total",bound:"totalUpper",target:c.jcRisk,direction:"upper",prob:false}
  ]:[])
 ];
}

export function candidateDiagnostics(config,row,record){
 if(!record||!row)return null;
 const ex=config.experiment,policy=row.policy??"";
 if(["alternatives","riskBounds"].includes(ex)){
  const keys={marginal_expected_risk:"crcBound",pac_mean_risk:"pacBound",pac_bernstein:"bernsteinBound",pac_combined:"combinedBound"},k=keys[row.guarantee];
  if(!k||!Array.isArray(record.trace))return null;
  const requirements=[{id:"risk",label:"Критерий "+k,prob:false,direction:"upper",target:config.autoRiskTarget,bound:k}];
  const candidates=record.trace.map(t=>({id:t.threshold,bounds:t,native:null,selected:row.threshold!==null&&row.threshold===t.threshold,compatible:null}));
  return diagnosticGrid(requirements,candidates,"Калибровочные пороги; критерий среднего вклада, не поточечный сертификат");
 }
 let candidates,requirements,scope;
 if(ex==="safeDecision"){
  if(!/^M1[34](?:\s|$)/.test(policy))return null;
  const errorOnly=/^M13(?:\s|$)/.test(policy);
  requirements=policyRequirements(config,{errorOnly});
  candidates=(record.candidates??[]).map(v=>({id:v.id,bounds:v,native:errorOnly?v.errorFeasible:v.feasible,selected:row.candidate===v.id,compatible:null}));
  scope=errorOnly?"M13: ограничения только на условные ошибки":"M14: совместные ограничения ошибок и автоматизации";
 }else if(ex==="eventCertificates"){
  const j=["M14-V: валидация","M14-E: событийные границы","M14-W: взвешенный бюджет и Бернштейн"].indexOf(policy);
  if(j<0)return null;
  requirements=policyRequirements(config);
  candidates=(record.candidates??[]).map(v=>({id:v.id,bounds:v.bounds?.[j],native:v.feasible?.[j],selected:row.candidate===v.id,compatible:record.compatible}));
  scope="Событийное семейство: "+policy;
 }else if(ex==="jointSafe"){
  const epoch=record.epochs?.find(e=>e.epoch===row.epoch),fit=epoch?.fit;if(!fit)return null;
  requirements=policyRequirements(config,{joint:true});
  candidates=(fit.candidates??[]).map(v=>({id:v.id,bounds:v.bounds,native:v.feasible,selected:row.selected===v.id,compatible:fit.compatible===false?false:v.compatible}));
  scope="Совместные ограничения выбранной эпохи";
 }else return null;
 return diagnosticGrid(requirements,candidates,scope);
}

export function diagnosticGrid(requirements,candidates,scope){
 if(!Array.isArray(candidates)||!candidates.length||!requirements.length||new Set(candidates.map(v=>v.id)).size!==candidates.length)return null;
 const rows=candidates.map(v=>{
  const cells=requirements.map(r=>{const margin=signedMargin(v.bounds?.[r.bound],r.target,r.direction);return {id:r.id,margin,status:margin===null?"unknown":margin>=0?"pass":"fail"};});
  const allPass=cells.every(c=>c.status==="pass"),known=cells.every(c=>c.status!=="unknown");
  const status=v.compatible===false?"incompatible":cells.some(c=>c.status==="fail")?"fail":!known?"unknown":v.native===false?"other_gate":allPass?"pass":"unknown";
  return {id:v.id,selected:v.selected,native:typeof v.native==="boolean"?v.native:null,compatible:typeof v.compatible==="boolean"?v.compatible:null,cells,status};
 });
 const totals=requirements.map(r=>({id:r.id,label:r.label,fail:rows.filter(v=>v.cells.find(c=>c.id===r.id).status==="fail").length,unknown:rows.filter(v=>v.cells.find(c=>c.id===r.id).status==="unknown").length}));
 return {scope,requirements,rows,totals,total:rows.length,nativePass:rows.every(r=>r.native!==null)?rows.filter(r=>r.native).length:null,incompatible:rows.filter(r=>r.status==="incompatible").length,otherGate:rows.filter(r=>r.status==="other_gate").length,unknown:rows.filter(r=>r.status==="unknown").length};
}

export function pairEffects(raw,scenario,baseline,{requireEqual=false,tolerance=1e-8}={}){
 if(!Array.isArray(raw)||baseline===6)return null;
 const a=raw.filter(r=>r.scenario===scenario&&r.method===6),b=raw.filter(r=>r.scenario===scenario&&r.method===baseline);
 const ids=x=>x.map(r=>r.rep);
 if(!sameRepeatIds(ids(a),ids(b))||![...a,...b].every(r=>Number.isFinite(r.coverage)&&r.coverage>=-tolerance&&r.coverage<=1+tolerance&&Number.isFinite(r.loss)&&r.loss>=0))return null;
 const bm=new Map(b.map(r=>[r.rep,r])),pairs=a.map(r=>{const peer=bm.get(r.rep);return {rep:r.rep,loss:peer.loss-r.loss,coverage:r.coverage-peer.coverage,baseLoss:peer.loss};});
 const gap=Math.max(...pairs.map(r=>Math.abs(r.coverage)));
 if(requireEqual&&gap>tolerance)return null;
 const delta=mean(pairs.map(r=>r.loss)),baseLoss=mean(pairs.map(r=>r.baseLoss)),eps=1e-12;
 return {scenario,baseline,n:pairs.length,lossDelta:delta,coverageDelta:mean(pairs.map(r=>r.coverage)),relativeLoss:baseLoss>0?delta/baseLoss:null,maxCoverageGap:gap,better:pairs.filter(r=>r.loss>eps).length,worse:pairs.filter(r=>r.loss< -eps).length,tied:pairs.filter(r=>Math.abs(r.loss)<=eps).length,min:Math.min(...pairs.map(r=>r.loss)),max:Math.max(...pairs.map(r=>r.loss)),pairs};
}

export function scenarioEffects(raw,contrasts,baseline,{complete=false,series="fixed",rep=null}={}){
 if(!complete||!["fixed","matched","validation"].includes(series))return [];
 const source=raw.filter(r=>rep===null||r.rep===rep),scenarios=[...new Set(source.map(r=>r.scenario).filter(Number.isFinite))].sort((a,b)=>a-b);
 return scenarios.map(s=>{
  const effect=pairEffects(source,s,baseline,{requireEqual:series==="matched"});
  const cert=series==="matched"&&rep===null?contrasts.find(r=>r.scenario===s&&r.baseline===baseline):null;
  const valid=effect&&cert&&cert.reps===effect.n&&Number.isFinite(cert.difference)&&Math.abs(cert.difference-effect.lossDelta)<=1e-10&&orderedInterval(cert.lower,cert.upper);
  const lower=valid?cert.lower:null,upper=valid?cert.upper:null;
  return {scenario:s,effect,lower,upper,status:!effect?"unavailable":baseline===10?"oracle":lower!==null&&lower>0?"advantage":upper!==null&&upper<0?"disadvantage":lower!==null?"unresolved":"descriptive"};
 });
}

export function mcQuality(rows,metric){
 const groups=new Map();
 for(const r of rows){const key=JSON.stringify([r.decisionMethod??r.method??null,r.algorithm??r.policy??null]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 return [...groups.values()].map(a=>{
  const first=a[0],exactKey="exact"+metric[0].toUpperCase()+metric.slice(1),unique=a.every(r=>Number.isSafeInteger(r.rep)&&r.rep>=0)&&new Set(a.map(r=>r.rep)).size===a.length;
  const values=unique?a.filter(r=>Number.isFinite(r[metric])):[],paired=values.filter(r=>Number.isFinite(r[exactKey])),errors=paired.map(r=>r[metric]-r[exactKey]),intervals=values.filter(r=>orderedInterval(r[metric+"Low"],r[metric+"High"])),checked=intervals.filter(r=>Number.isFinite(r[exactKey])),se=values.map(r=>r[metric+"SE"]).filter(v=>Number.isFinite(v)&&v>=0);
  return {method:first.decisionMethod??first.method,algorithm:first.algorithm??first.policy,valid:unique,reps:a.length,n:values.length,estimateMean:mean(values.map(r=>r[metric])),exactMean:mean(paired.map(r=>r[exactKey])),pairedEstimateMean:mean(paired.map(r=>r[metric])),nExact:paired.length,meanError:mean(errors),mae:mean(errors.map(Math.abs)),rmse:errors.length?Math.sqrt(mean(errors.map(v=>v*v))):null,nInterval:intervals.length,meanWidth:mean(intervals.map(r=>r[metric+"High"]-r[metric+"Low"])),nChecked:checked.length,covered:checked.length?checked.filter(r=>r[exactKey]>=r[metric+"Low"]-1e-10&&r[exactKey]<=r[metric+"High"]+1e-10).length:null,nSE:se.length,meanSE:mean(se)};
 });
}
