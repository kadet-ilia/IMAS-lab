// A4-P2 prospective adaptive-window/economic withdrawal study.
// Not part of dynamics-p2-confirm-1. Complete labels delayed, synthetic MCAR.
import {validateDynamicsP2,p2Random,scenarioSchedule,scenarioLaw,truePosterior,researchSample,researchGeometry,researchFit,researchDecision,researchGate} from "./dynamicsP2.js";
export const ADAPT_SCHEMA="e2-a4-adaptive-1";
export const ADAPT_POLICIES=["fixed","long","short","adaptive","withdraw","economic"];
export const ADAPT_DEFAULTS={scoreThreshold:.22,economicWindow:80,economicHorizon:200,withdrawCost:5,labelCost:.01,economicMargin:.02};
const finite=Number.isFinite,integer=Number.isInteger,sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>a.length?sum(a)/a.length:null,seq=n=>Array.from({length:n},(_,i)=>i);
const seedFor=(s,i)=>((s+Math.imul(i+1,0x9e3779b9))>>>0)||1;
const loss=(c,a,x)=>a===2?c.c:a===0?c.b*x:x?c.d:c.f;
function config(raw){const c={...ADAPT_DEFAULTS,...validateDynamicsP2(raw),...Object.fromEntries(Object.keys(ADAPT_DEFAULTS).filter(k=>raw[k]!==undefined).map(k=>[k,raw[k]]))};
 if(!finite(c.scoreThreshold)||c.scoreThreshold<=0||c.scoreThreshold>1||!integer(c.economicWindow)||c.economicWindow<10||c.economicWindow>500||!integer(c.economicHorizon)||c.economicHorizon<1||c.economicHorizon>20000||!["withdrawCost","labelCost","economicMargin"].every(k=>finite(c[k])&&c[k]>=0&&c[k]<=1000)||c.steps*c.dynP2Reps*c.groups.reduce((s,n)=>s+(n+1)*(n+2),0)>4000000)throw Error("invalid adaptive research budget/parameters");
 return c;
}
export function windowScore(history,W,groups){
 // Class-conditional TV distance between disjoint W-sized recent/previous blocks.
 // Max over groups/classes; deterministic heuristic, not a calibrated test.
 return Math.max(...history.flatMap(h=>groups.map((n,g)=>{
  const old=Array(n+1).fill(0),fresh=old.slice();
  h.slice(-2*W,-W).forEach(v=>old[v.full[g]]++);h.slice(-W).forEach(v=>fresh[v.full[g]]++);
  return sum(old.map((v,j)=>Math.abs(v-fresh[j])))/(2*W);
 })));
}
function metrics(c,events,j){
 const n=events.length,n1=sum(events.map(v=>v.x)),n0=n-n1,miss=events.filter(e=>e.x===1&&e.actions[j]===0).length,fp=events.filter(e=>e.x===0&&e.actions[j]===1).length;
 return {policy:ADAPT_POLICIES[j],loss:mean(events.map(e=>e.totalLosses[j])),decisionLoss:mean(events.map(e=>e.decisionLosses[j])),coverage:events.filter(e=>e.actions[j]!==2).length/n,fn:n1?miss/n1:null,fp:n0?fp/n0:null,violation:mean(events.map(e=>e.violation[j])),withdrawn:events.filter(e=>["train","validate","rejected"].includes(e.phases[j-4])).length/n};
}
export function evaluateAdaptiveP2(raw,unit){
 const c=config(raw);if(!integer(unit.rep)||unit.rep<0||unit.rep>=c.dynP2Reps||![0,c.shift].includes(unit.shift))throw Error("invalid adaptive unit");
 const W=c.dynWindow,D=Math.max(1,c.delay),G=c.groups.map(researchGeometry),seeds={history:seedFor(c.seed,100000+unit.rep*4),stream:seedFor(c.seed,100001+unit.rep*4),regime:seedFor(c.seed,100002+unit.rep*4)};
 const schedule=scenarioSchedule(c,unit.shift,seeds.regime),nominal=scenarioLaw(c,0),hr=p2Random(seeds.history),rng=p2Random(seeds.stream);
 const history=[0,1].map(x=>seq(2*W).map((_,i)=>({...researchSample(c,nominal,hr,x),time:i-2*W})));
 const level=c.alpha/(3*(2*W+c.steps+1)),fixed=researchFit(c,history,W,1,G,level);
 let short=fixed,long=researchFit(c,history,2*W,1,G,level),adaptive=long,window=2*W,released=0,alarm=null,score=0,shadow=[];
 const guards=[{phase:"nominal",fit:null,fitAt:null,gateRows:[],gate:null},{phase:"nominal",fit:null,fitAt:null,gateRows:[],gate:null}];
 const events=[],updates=[],transitions=[],gates=[],cached=new Map();
 const phase=(j,t,value,reason)=>{guards[j].phase=value;transitions.push({policy:ADAPT_POLICIES[j+4],t,phase:value,reason});};
 const lawAt=a=>{if(!cached.has(a))cached.set(a,scenarioLaw(c,a));return cached.get(a);};
 for(let t=0;t<c.steps;t++){
  while(released<=t-D){
   const e=events[released++],v={x:e.x,full:e.full,obs:e.obs,time:e.t};
   history[v.x].push(v);history[v.x].shift();
   shadow.push({t:e.t,difference:e.decisionLosses[3]-c.c});if(shadow.length>c.economicWindow)shadow.shift();
   for(const [j,g] of guards.entries())if(g.phase==="validate"&&v.time>g.fitAt){
    g.gateRows.push(v);
    if(g.gateRows.length===c.dynGateN){
     g.gate=researchGate(c,g.gateRows,g.fit);gates.push({policy:ADAPT_POLICIES[j+4],at:t,fitAt:g.fitAt,times:g.gateRows.map(v=>v.time),...g.gate});
     phase(j,t,g.gate.accepted?"admitted":"rejected","fresh_holdout");
    }
   }
  }
  let charge=[0,0];
  if(t%c.updateEvery===0){
   short=researchFit(c,history,W,1,G,level);long=researchFit(c,history,2*W,1,G,level);
   score=windowScore(history,W,c.groups);window=score>=c.scoreThreshold?W:2*W;adaptive=window===W?short:long;
   if(alarm===null&&score>=c.scoreThreshold){
    const value=shadow.length===c.economicWindow?mean(shadow.map(v=>v.difference)):null,threshold=c.withdrawCost/c.economicHorizon+c.economicMargin,withdraw=value!==null&&value>threshold;
    alarm={t,score,threshold:c.scoreThreshold,economicValue:value,economicThreshold:threshold,economicWithdrawal:withdraw,shadowTimes:shadow.map(v=>v.t)};
    phase(0,t,"train","unconditional_alarm");charge[0]=c.withdrawCost;
    if(withdraw){phase(1,t,"train","economic_alarm");charge[1]=c.withdrawCost;}
   }
   for(const [j,g] of guards.entries())if(g.phase==="train"&&history.every(h=>h.slice(-W).every(v=>v.time>alarm.t))){
    g.fit=short;g.fitAt=t;phase(j,t,"validate","post_alarm_fit");
   }
   updates.push({t,released,score,window,history:history.map(h=>h.map(v=>v.time)),shadowTimes:shadow.map(v=>v.t)});
  }
  const law=lawAt(schedule.levels[t]),v=researchSample(c,law,rng),base=[fixed,long,short,adaptive].map(T=>researchDecision(c,T,v.obs));
  const actions=[...base,...guards.map(g=>g.phase==="nominal"?base[3]:g.phase==="admitted"?researchDecision(c,g.fit,v.obs):2)];
  const decisionLosses=actions.map(a=>loss(c,a,v.x)),totalLosses=decisionLosses.map((L,j)=>L+c.labelCost+(j>=4?charge[j-4]:0));
  const posterior=truePosterior(c,law,v.obs);if(posterior===null)throw Error("zero mass observation");
  const violation=actions.map(a=>+(a!==2&&(a===0?c.b*posterior:c.f+(c.d-c.f)*posterior)>c.c+1e-10));
  events.push({t,x:v.x,full:v.full,obs:v.obs,level:schedule.levels[t],reveal:t+D,released,window,score,phases:guards.map(g=>g.phase),actions,decisionLosses,totalLosses,charges:charge,violation,posterior});
 }
 const summary=ADAPT_POLICIES.map((_,j)=>metrics(c,events,j));
 return {schema:ADAPT_SCHEMA,unit,config:c,seeds,alarm,events,updates,transitions,gates,summary,changePoints:schedule.changes,scope:"single_alarm_heuristic_adaptive_window_and_economic_withdrawal_frozen_readmission_not_safety_policy",operationalApproval:false};
}
export function auditAdaptiveP2(r){
 const c=r.config,W=c.dynWindow,D=Math.max(1,c.delay),ev=r.events,errors=[];let checks=0;
 const check=(v,code,t)=>{checks++;if(!v)errors.push({code,t});};
 const near=(a,b)=>a===null&&b===null||finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));
 if(ev?.length!==c.steps)return {valid:false,checks,errors:[{code:"event_count"}]};
 const history=[0,1].map(()=>seq(2*W).map(i=>i-2*W));let u=0;
 for(let t=0;t<c.steps;t++){
  const e=ev[t];check(e.t===t&&[0,1].includes(e.x)&&e.reveal===t+D&&e.released===Math.max(0,t-D+1),"clock",t);
  if(t>=D){history[ev[t-D].x].push(t-D);history[ev[t-D].x].shift();}
  if(t%c.updateEvery===0){
   const z=r.updates[u++];check(z?.t===t&&z.released===e.released&&JSON.stringify(z.history)===JSON.stringify(history),"window_ids",t);
   check(z?.window===(z?.score>=c.scoreThreshold?W:2*W),"window_rule",t);
  }
  for(let j=0;j<6;j++){
   const a=e.actions[j],expected=loss(c,a,e.x),charge=j>=4?e.charges[j-4]:0;
   check([0,1,2].includes(a)&&near(e.decisionLosses[j],expected)&&near(e.totalLosses[j],expected+c.labelCost+charge),"loss",t);
   check(e.violation[j]===+(a!==2&&(a===0?c.b*e.posterior:c.f+(c.d-c.f)*e.posterior)>c.c+1e-10),"violation",t);
   if(j>=4){const p=e.phases[j-4];check(p==="nominal"?a===e.actions[3]:p==="admitted"||a===2,"guard_action",t);}
  }
 }
 check(u===r.updates.length,"update_count",c.steps);
 const a=r.alarm;
 if(a){
  const z=r.updates.find(z=>z.t===a.t),times=Array.from({length:Math.min(c.economicWindow,Math.max(0,a.t-D+1))},(_,i)=>Math.max(0,a.t-D+1-c.economicWindow)+i);
  check(z?.score>=c.scoreThreshold&&r.updates.filter(v=>v.t<a.t).every(v=>v.score<c.scoreThreshold)&&JSON.stringify(times)===JSON.stringify(a.shadowTimes),"alarm_causal",a.t);
  const value=times.length===c.economicWindow?mean(times.map(t=>ev[t].decisionLosses[3]-c.c)):null,threshold=c.withdrawCost/c.economicHorizon+c.economicMargin;
  check(near(a.economicValue,value)&&near(a.economicThreshold,threshold)&&a.economicWithdrawal===(value!==null&&value>threshold),"economic_rule",a.t);
 }else check(r.updates.every(v=>v.score<c.scoreThreshold),"missing_alarm",null);
 for(const [j,name] of ADAPT_POLICIES.slice(4).entries()){
  const tr=r.transitions.filter(v=>v.policy===name),gs=r.gates.filter(v=>v.policy===name);let state="nominal",i=0;
  const should=!!a&&(j===0||a.economicWithdrawal);check((tr[0]?.phase==="train")===should,"withdraw_rule",a?.t);
  for(let t=0;t<c.steps;t++){while(tr[i]?.t===t){const p=tr[i++].phase;check(({nominal:["train"],train:["validate"],validate:["admitted","rejected"],admitted:[],rejected:[]})[state]?.includes(p),"phase_order",t);state=p;}check(ev[t].phases[j]===state,"phase_ledger",t);check(near(ev[t].charges[j],should&&t===a.t?c.withdrawCost:0),"withdraw_charge",t);}
  check(i===tr.length&&gs.length<=1,"transition_count",null);
  const fit=tr.find(v=>v.phase==="validate");
  if(fit){const z=r.updates.find(v=>v.t===fit.t);check(z&&z.history.every(h=>h.slice(-W).every(t=>t>a.t&&ev[t]?.reveal<=fit.t)),"fresh_fit",fit.t);}
  for(const g of gs){
   const times=seq(c.dynGateN).map(i=>g.fitAt+1+i),m=g.metrics,aa=g.gateActions;
   check(fit?.t===g.fitAt&&JSON.stringify(g.times)===JSON.stringify(times)&&g.at===times.at(-1)+D&&times.every(t=>ev[t]?.reveal<=g.at)&&aa?.length===times.length&&aa.every(a=>[0,1,2].includes(a)),"fresh_gate",g.at);
   if(aa?.length===times.length&&times.every(t=>ev[t])){
    const n=times.length,n1=sum(times.map(t=>ev[t].x)),n0=n-n1,miss=times.filter((t,i)=>ev[t].x===1&&aa[i]===0).length,fp=times.filter((t,i)=>ev[t].x===0&&aa[i]===1).length;
    const L=mean(times.map((t,i)=>loss(c,aa[i],ev[t].x))),C=mean(aa.map(a=>+(a!==2))),level=c.alpha/(4*c.dynGateAttempts),h=n=>Math.sqrt(Math.log(1/level)/(2*n));
    const b={loss:L+Math.max(c.b,c.f,c.d,c.c)*h(n),coverage:Math.max(0,C-h(n)),fn:n1?Math.min(1,miss/n1+h(n1)):null,fp:n0?Math.min(1,fp/n0+h(n0)):null};
    check(m.n===n&&m.n0===n0&&m.n1===n1&&near(m.loss,L)&&near(m.coverage,C)&&near(m.fn,n1?miss/n1:null)&&near(m.fp,n0?fp/n0:null)&&Object.keys(b).every(k=>near(g.bound[k],b[k]))&&near(g.level,level),"gate_arithmetic",g.at);
    const ok=b.loss<=c.dynRiskMax&&b.coverage>=c.dynCoverageMin&&b.fn!==null&&b.fn<=c.dynFNMax&&b.fp!==null&&b.fp<=c.dynFPMax;check(g.accepted===ok&&tr.some(v=>v.t===g.at&&v.phase===(ok?"admitted":"rejected")),"gate_rule",g.at);
   }
  }
 }
 for(const [j,p] of r.summary.entries()){const z=metrics(c,ev,j);check(p.policy===z.policy&&Object.keys(z).filter(k=>k!=="policy").every(k=>near(z[k],p[k])),"summary",j);}
 return {valid:errors.length===0,checks,errors,scope:"recorded_event_clock_window_ids_gate_arithmetic_and_cost_not_independent_policy_replay"};
}
export function adaptiveStudy(raw){
 const c=config(raw),units=seq(c.dynP2Reps).flatMap(rep=>(c.shift===0||c.dynScenario==="stationary"?[0]:[0,c.shift]).map(shift=>({rep,shift})));
 const records=units.map(u=>evaluateAdaptiveP2(c,u)),audits=records.map(auditAdaptiveP2);
 if(audits.some(a=>!a.valid))throw Error("adaptive ledger mismatch");
 const policies=[...new Set(units.map(u=>u.shift))].flatMap(shift=>ADAPT_POLICIES.map((policy,j)=>{
  const a=records.filter(r=>r.unit.shift===shift),values=a.map(r=>r.summary[j]),delta=a.map(r=>r.summary[j].loss-r.summary[3].loss),n=a.length;
  return {shift,policy,n,...Object.fromEntries(["loss","decisionLoss","coverage","fn","fp","violation","withdrawn"].map(k=>[k,values.every(v=>finite(v[k]))?mean(values.map(v=>v[k])):null])),excessVsAdaptive:mean(delta),positiveVsAdaptive:delta.filter(v=>v<0).length};
 }));
 return {schema:ADAPT_SCHEMA,config:c,units,records,audits,policies,scope:"prospective_paired_synthetic_exploratory_not_frozen_confirmation",operationalApproval:false};
}
