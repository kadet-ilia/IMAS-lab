// A1-P2: separate design, equal-work audit, and reproducible export. No changes to native estimates.
import {pairEffects,mcQuality,policyRequirements,signedMargin} from "./a1Analytics.js";
import {orderedInterval} from "./a1Correctness.js";
export function validWork(c,variant,r){
 const B=c?.groups?.length;
 if(!Number.isSafeInteger(B)||B<1||!Number.isSafeInteger(c.mcN)||c.mcN<1||!Number.isSafeInteger(r?.N)||r.N<1)return null;
 const pos=n=>Number.isSafeInteger(n)&&n>=0;
 if(variant==="equalWork"){
  const K=c.workParticles,blocks=Math.floor(c.mcN/K);
  if(!Number.isSafeInteger(K)||K<1||![r.pilotBlocks,r.groupDraws,r.pilotGroupDraws,r.totalGroupDraws].every(pos)||r.particles!==K||r.totalBlocks!==blocks||r.N+r.pilotBlocks!==blocks||r.groupDraws!==r.N*K*B||r.pilotGroupDraws!==r.pilotBlocks*K*B||r.totalGroupDraws!==blocks*K*B||r.groupDraws+r.pilotGroupDraws!==r.totalGroupDraws)return null;
  return {total:r.totalGroupDraws,pilot:r.pilotGroupDraws,main:r.groupDraws,units:r.N,unit:"blocks"};
 }
 if(variant==="multiRare"){
  if(![r.pilotN,r.totalN,r.totalGroupDraws].every(pos)||r.totalN!==c.mcN||r.N+r.pilotN!==r.totalN||r.totalGroupDraws!==r.totalN*B)return null;
  return {total:r.totalGroupDraws,pilot:r.pilotN*B,main:r.N*B,units:r.N,unit:"requests"};
 }
 return null;
}

export function nativeSquaredMetric(c,variant,metric,r,suffix){
 let key=metric,factor=1;
 if(variant==="multiRare"){
  if(metric==="coverage")key="abstain";
  else if(metric==="miss"){key="fn";factor=c.prior;}
  else if(metric==="false"){key="fp";factor=1-c.prior;}
 }else{
  if(metric==="fn"){key="miss";factor=1/c.prior;}
  else if(metric==="fp"){key="false";factor=1/(1-c.prior);}
 }
 const raw=r?.[key+suffix],v=raw*factor**2;
 return Number.isFinite(raw)&&raw>=0&&Number.isFinite(factor)&&Number.isFinite(v)?v:null;
}

export function equalBudgetAudit(config,variant,rows,metric,complete){
 if(!["equalWork","multiRare"].includes(variant)||!Array.isArray(rows)||!["coverage","loss","miss","false","fn","fp"].includes(metric))return [];
 const exactKey="exact"+metric[0].toUpperCase()+metric.slice(1),kind=variant==="multiRare"?"conditional_exact_mse":"estimated_work_variance",suffix=variant==="multiRare"?"MSE":"WorkVariance";
 const out=[];
 for(const r of rows){
  const same=rows.filter(v=>v.rep===r.rep&&v.decisionMethod===r.decisionMethod);
  const bases=same.filter(v=>variant==="equalWork"?v.kind==="direct":v.kind===0);
  const base=bases.length===1?bases[0]:null,w=validWork(config,variant,r),b=validWork(config,variant,base);
  const unique=Number.isSafeInteger(r.rep)&&r.rep>=0&&Number.isSafeInteger(r.decisionMethod)&&new Set(same.map(v=>v.kind)).size===same.length;
  const sameTruth=Number.isFinite(r[exactKey])&&Number.isFinite(base?.[exactKey])?Math.abs(r[exactKey]-base[exactKey])<=1e-10*Math.max(1,Math.abs(r[exactKey])):null;
  const valid=unique&&!!w&&!!b&&w.total===b.total&&sameTruth!==false&&r.decisionMethod===6;
  const value=nativeSquaredMetric(config,variant,metric,r,suffix),reference=nativeSquaredMetric(config,variant,metric,base,suffix);
  const comparable=valid&&complete&&value!==null&&reference!==null&&(variant!=="multiRare"||sameTruth===true);
  const ratio=comparable&&reference>0&&Number.isFinite(value/reference)?value/reference:null;
  out.push({rep:r.rep,method:r.decisionMethod,algorithm:r.algorithm,kind:r.kind,metric,measure:kind,work:w?.total??null,pilot:w?.pilot??null,main:w?.main??null,units:w?.units??null,unit:w?.unit??null,referenceWork:b?.total??null,workVerified:valid,sameTruth,value,reference,ratio,status:!valid?"incomparable":!complete?"preliminary":!comparable?"unavailable":reference===0?"zero_reference":"comparable"});
 }
 return out;
}

export function plannedPairs({alpha=.05,family=4,power=.8,effect,lossMax,actual=0,precision=null}={}){
 if(![alpha,power,effect,lossMax].every(Number.isFinite)||alpha<=0||alpha>=1||power<=0||power>=1||effect<=0||lossMax<=0||effect>lossMax||!Number.isSafeInteger(family)||family<1||!Number.isSafeInteger(actual)||actual<0)return null;
 // D in [-L,L]. A two-sided Bonferroni Hoeffding interval; one-sided alternative.
 const beta=1-power,span=2*lossMax,critical=Math.sqrt(Math.log(2*family/alpha)),target=Math.sqrt(Math.log(1/beta));
 const count=Math.ceil(span**2*(critical+target)**2/(2*effect**2));
 const precisionN=Number.isFinite(precision)&&precision>0?Math.ceil(span**2*Math.log(2*family/alpha)/(2*precision**2)):null;
 if(!Number.isSafeInteger(count)||precisionN!==null&&!Number.isSafeInteger(precisionN))return null;
 const half=actual>0?span*Math.sqrt(Math.log(2*family/alpha)/(2*actual)):null;
 const powerLower=half===null?null:effect<=half?0:Math.max(0,1-Math.exp(-2*actual*(effect-half)**2/span**2));
 return {alpha,family,power,effect,lossMax,actual,required:count,additional:Math.max(0,count-actual),precision,precisionN,half,powerLower,assumptions:"Independent fixed-count paired calibrations, common law, bounded losses, pre-specified family and effect; conservative Hoeffding design, not post-hoc t-test power."};
}

export function pairedPlanContext(result,active,config,complete){
 if(!complete||!["matched","paired"].includes(active?.series)||active.rep!==null)return null;
 const raw=result?.raw?.matched??[],scenarios=[...new Set(raw.map(r=>r.scenario))],family=scenarios.length*4,contrasts=(result?.tables?.paired??[]).filter(r=>r.scenario===active.scenario&&[3,4,8,11].includes(r.baseline));
 if(!family)return null;
 return {family,lossMax:Math.max(config.b,config.f,config.d,config.c),alpha:config.alpha,contrasts:contrasts.map(r=>{
  const e=pairEffects(raw,active.scenario,r.baseline,{requireEqual:true});
  return {baseline:r.baseline,n:e&&e.n===r.reps?e.n:null,delta:e?.lossDelta??null,lower:Number.isFinite(r.lower)?r.lower:null,upper:Number.isFinite(r.upper)?r.upper:null};
 })};
}

export function reportData({kind,config,complete,integrity=true,scope={},rows=[],findings=[],budget=[],design=null,source=null,metric="loss"}){
 const valid=integrity===true,done=valid&&complete===true,values=valid&&Array.isArray(rows)?rows:[];
 const finiteOrNull=v=>Number.isFinite(v)?v:null;
 const clean=values.map(r=>({
  scenario:r.scenario??scope.scenario??null,method:r.decisionMethod??r.method??null,policy:r.policy??r.algorithm??null,rep:r.rep??null,epoch:r.epoch??null,
  coverage:finiteOrNull(r.coverage),loss:finiteOrNull(r.loss),miss:finiteOrNull(r.miss),false:finiteOrNull(r.false),
  fn:finiteOrNull(r.miss_given_threat??r.fn),fp:finiteOrNull(r.false_given_no_threat??r.fp),
  metric:kind==="mc"?metric:null,estimate:kind==="mc"?finiteOrNull(r[metric]):null,exact:kind==="mc"?finiteOrNull(r["exact"+metric[0].toUpperCase()+metric.slice(1)]):null,
  lower:kind==="mc"&&orderedInterval(r[metric+"Low"],r[metric+"High"])?r[metric+"Low"]:null,upper:kind==="mc"&&orderedInterval(r[metric+"Low"],r[metric+"High"])?r[metric+"High"]:null,
  nativeStatus:r.status??null,fnUpper:finiteOrNull(r.fnUpper),fpUpper:finiteOrNull(r.fpUpper),coverageLower:finiteOrNull(r.coverageLower),lossUpper:finiteOrNull(r.lossUpper)
 }));
 const quality=kind==="mc"?mcQuality(values,metric):[];
 const policy=kind==="policy"&&valid?values.find(r=>r.policy===scope.policy&&r.rep===scope.rep&&(r.epoch??null)===(scope.epoch??null)):null;
 const requirements=policy&&!["alternatives","riskBounds"].includes(config.experiment)?policyRequirements(config,{errorOnly:config.experiment==="safeDecision"&&/^M13(?:\s|$)/.test(policy.policy),joint:config.experiment==="jointSafe"}).map(r=>({...r,actualValue:finiteOrNull(policy[r.actual]),boundValue:finiteOrNull(policy[r.bound]),actualMargin:signedMargin(policy[r.actual],r.target,r.direction),conditionalMargin:signedMargin(policy[r.bound],r.target,r.direction,done&&findings.some(f=>f.status==="conditional"))})):[];
 const computed=quality.filter(q=>q.nExact>0).map(q=>({status:"descriptive",statement:`M${q.method} / ${q.algorithm}: ${q.nExact}/${q.reps} пар с эталоном; RMSE=${q.rmse??"нет"}; совпадения эталона и ДИ: ${q.covered??"нет"}/${q.nChecked}.`,detail:"Описательная точность оценивания, не теоретическая MSE и не доказательство превосходства политики."}));
 return {schema:"e2-a1-p2-report-1",kind,scope,config,quality,requirements,status:!valid?"invalid":done?"complete":"preliminary",scientificAcceptance:false,operationalApproval:false,rows:clean,findings:valid?[...findings.filter(f=>done||!["statistical","conditional"].includes(f.status)),...computed]:[],budget:valid?budget:[],design:done?design:null,source:valid?source:null,limitations:["Synthetic model; not field evidence.","Native intervals and their families are not interchangeable.","Missing values are not zero; no operational admission or scientific novelty follows from the export.","Planning assumptions must be fixed before independent confirmation."]};
}

export function csvCell(value){
 const raw=value===null||value===undefined?"":typeof value==="object"?JSON.stringify(value):String(value);
 // protect textual cells only; numeric negatives retain numeric semantics
 const s=typeof value==="string"&&/^[\s]*[=+\-@\t\r]/.test(raw)?"'"+raw:raw;
 return '"'+s.replace(/"/g,'""')+'"';
}

export function csvTable(rows){
 if(!rows.length)return "";
 const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))];
 return [keys.map(csvCell).join(";"),...rows.map(r=>keys.map(k=>csvCell(r[k])).join(";"))].join("\r\n")+"\r\n";
}

export function reportMarkdown(report){
 const fmt=v=>Number.isFinite(v)?String(v):"—",safe=v=>String(v??"—").replace(/[\r\n|]/g," ");
 const lines=["# E2 / A1 — научный отчёт","",`Статус: ${report.status}. Контекст: ${JSON.stringify(report.scope)}.`,`Научная и эксплуатационная приёмка: не установлены.`,"","## Постановка","", "```json",JSON.stringify(report.config,null,2),"```","","## Результаты","", "| S | Метод / политика | Повтор / эпоха | γ | R | FN (условная) | FP (условная) |","|---|---|---|---:|---:|---:|---:|",...report.rows.map(r=>`| ${safe(r.scenario)} | ${safe(r.method)} / ${safe(r.policy)} | ${safe(r.rep)} / ${safe(r.epoch)} | ${fmt(r.coverage)} | ${fmt(r.loss)} | ${fmt(r.fn)} | ${fmt(r.fp)} |`),"","γ, FN и FP — доли (не проценты); R — усл. ед. / запрос. Границы, эталоны и первичные данные — в JSON/CSV.","","## Выводы",...report.findings.map(f=>`- [${safe(f.status)}] ${safe(f.statement??f.label)} ${safe(f.detail??"")}`),"","## Сопоставление бюджета",...report.budget.map(r=>`- M${r.method} / ${safe(r.algorithm)}, R${r.rep+1}: работа ${fmt(r.work)}, пилот ${fmt(r.pilot)}, показатель ${safe(r.measure)} / ${safe(r.metric)}, отношение ${fmt(r.ratio)}, статус ${safe(r.status)}.`),"","## Планирование повторностей",report.design?JSON.stringify(report.design):"Нет применимого плана в текущем контексте.","","## Ограничения",...report.limitations.map(s=>"- "+s)];
 return lines.join("\n")+"\n";
}

export function publicationSvg(report,metric="loss"){
 if(!["coverage","loss","fn","fp","miss","false","estimate"].includes(metric))throw Error("Unknown publication metric");
 const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
 const groups=new Map();
 for(const r of report.rows){const key=JSON.stringify([r.scenario,r.method,r.policy,r.epoch]);if(!groups.has(key))groups.set(key,{label:[r.scenario===null?null:"S"+r.scenario,r.method===null?null:"M"+r.method,r.policy,r.epoch===null?null:"epoch "+r.epoch].filter(x=>x!==null).join(" / "),values:[]});if(Number.isFinite(r[metric]))groups.get(key).values.push(r[metric]);}
 const data=[...groups.values()].map(g=>({...g,value:g.values.length?g.values.reduce((a,b)=>a+b,0)/g.values.length:null}));
 // No silent truncation: full series retained; use explicit pagination if large.
 const max=Math.max(0,...data.map(r=>Math.abs(r.value??0))),scale=max||1,h=100+data.length*30;
 const rows=data.map((r,i)=>{const y=65+30*i,v=r.value;return `<text x="12" y="${y+12}" font-size="12">${esc(r.label)} (n=${r.values.length})</text>${v===null?"":`<rect x="${510+Math.min(0,v)*240/scale}" y="${y}" width="${Math.abs(v)*240/scale}" height="15" fill="#386e9f"/>`}<text x="780" y="${y+12}" font-size="12">${v===null?"—":esc(v.toPrecision(6))}</text>`;}).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="${h}" viewBox="0 0 1000 ${h}"><title>${esc("E2 A1 / "+metric+" / "+report.status)}</title><rect width="100%" height="100%" fill="white"/><g fill="#172536" font-family="sans-serif"><text x="12" y="23" font-size="17">E2 A1 — ${esc(metric)} (${esc(report.status)})</text><text x="12" y="43" font-size="11">Unweighted mean of available repetitions within each displayed context; fractions or loss/request. Descriptive only.</text><line x1="510" x2="510" y1="55" y2="${h-15}" stroke="#8795a7"/>${rows}</g></svg>`;
}
