import {GatewayError} from "../core/gateway.mjs";
const scenarios=["nominal","dynamic","on_off","collusion"];
const arms=["T1-M4-k2","T2-M4-k2","T2-M4-k4","T3-M4-k4","T3-M5-k4"];
const pairs=[[2,1],[3,2],[4,3],[4,2]];
export const scenarioNames={nominal:"Без атаки",dynamic:"Переменная интенсивность",on_off:"Чередование режимов",collusion:"Согласованное воздействие"};
const check=x=>{if(!x)throw new GatewayError("SOURCE_AUDIT_FAILED");};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const same=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-10;

// Reconstruct both phases and all pairwise contrasts from counts, never trust exported deltas.
export function comparisonEvidence(r){
 const {config:c,runs,warmup,beta,design,rows,contrasts}=r;
 check(r.version==="T3-E1-1"&&r.mode==="t3"&&design?.protocol==="comparison"&&r.operationalAuthorization===false&&
  design.runs===runs&&design.beta===beta&&design.seed===c.seed&&Number.isSafeInteger(runs)&&runs>0&&runs<=1000&&Number.isFinite(beta)&&beta>=0&&
  warmup===40&&c.n_steps===140&&c.n_agents===21&&c.n_byzantine===4&&c.trim_each_side===4&&c.paired_exogenous_events===true&&
  Array.isArray(rows)&&rows.length===20*runs&&Array.isArray(contrasts)&&contrasts.length===32);
 const index=new Map(),key=(s,a,i)=>[s,a,i].join("/");
 for(const row of rows){
  const {scenario,arm,run,phases:p}=row,k=key(scenario,arm,run);
  check(scenarios.includes(scenario)&&arms.includes(arm)&&Number.isSafeInteger(run)&&run>=0&&run<runs&&!index.has(k));
  index.set(k,row);
  const fields=["accepted","correctCount","incorrectCount","abstainCount","attackTicks"];
  for(const [name,ticks] of [["full",c.n_steps],["qualification",warmup],["operational",100]]){
   const v=p[name];
   check(v.ticks===ticks&&fields.every(f=>Number.isSafeInteger(v[f])&&v[f]>=0&&v[f]<=ticks)&&
    v.correctCount+v.incorrectCount===v.accepted&&v.accepted+v.abstainCount===ticks);
   for(const [rate,count] of [["correct","correctCount"],["incorrect","incorrectCount"],["coverage","accepted"],["abstain","abstainCount"]])
    check(same(v[rate],v[count]/ticks));
   if(name!=="qualification")check(same(row[name+"Loss"],v.incorrect+beta*v.abstain));
  }
  check(fields.every(f=>p.full[f]===p.qualification[f]+p.operational[f]));
 }
 const facts=[],seen=new Set();
 contrasts.forEach((v,i)=>{
  const {scenario,arm,reference,phase}=v,k=[scenario,arm,reference,phase].join("/");
  check(!seen.has(k)&&v.n===runs&&scenarios.includes(scenario)&&["full","operational"].includes(phase)&&
   pairs.some(([x,y])=>arm===arms[x]&&reference===arms[y]));
  seen.add(k);
  const samples=Array.from({length:runs},(_,j)=>{
   const a=index.get(key(scenario,arm,j)),b=index.get(key(scenario,reference,j));
   check(a.phases[phase].attackTicks===b.phases[phase].attackTicks);
   return {deltaLoss:a[phase+"Loss"]-b[phase+"Loss"],deltaCorrect:a.phases[phase].correct-b.phases[phase].correct};
  });
  for(const metric of ["deltaCorrect","deltaLoss"]){
   const values=samples.map(x=>x[metric]),value=mean(values),ci=v[metric].normal95;
   check(same(value,v[metric].mean));
   const h=runs>1?1.96*Math.sqrt(values.reduce((s,x)=>s+(x-value)**2,0)/(runs-1)/runs):null;
   check(h===null?ci===null:Array.isArray(ci)&&ci.length===2&&same(ci[0],value-h)&&same(ci[1],value+h));
   facts.push({metric,value,kind:"derived",unit:metric==="deltaLoss"?"loss_difference":"fraction_difference",
    denominator:"Парные прогоны, метод минус база",scope:{group:phase,scenario,method:arm,baseline:reference,runs},
    lower:ci?.[0]??null,upper:ci?.[1]??null,alpha:null,assumptions:["Normal approximation, unadjusted"],
    sources:["/contrasts/"+i+"/"+metric+"/mean"]});
  }
 });
 return facts;
}

