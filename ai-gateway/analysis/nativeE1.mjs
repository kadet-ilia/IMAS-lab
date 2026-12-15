import {GatewayError} from "../core/gateway.mjs";
import {canonicalSourceJSON} from "./canonical.mjs";
import {makePlan,assembleResult,TRUST_MODEL_VERSION} from "../../gui/src/trustEngine.js";
import {TRUST_METHOD_IDS} from "../../gui/src/trustMethods.js";
import {P2_MODES} from "../../gui/src/e1SensitivityP2.js";
import {passportForStudy} from "../../gui/src/metricPassport.js";
const fail=code=>{throw new GatewayError(code);};
const same=(a,b)=>canonicalSourceJSON(a)===canonicalSourceJSON(b);
const finite=Number.isFinite;
const passport=new Map(passportForStudy("trust").map(d=>[d.code,d]));
const additional={mae_to_truth:"native_action",bias:"native_action",attack_rmse:"native_action",attack_coverage:"fraction",trust_separation:"fraction",trust_honest:"fraction",trust_bad:"fraction",trim_guarantee_rate:"fraction",trim_effective_mean:"count",trim_reduced_rate:"fraction",trust_comparable_ticks:"ticks",trim_evaluable_ticks:"ticks",no_available_ticks:"ticks",preserved_functionality:"fraction"};
function fact(out,{metric,scope,value,source,kind="estimate",unit,denominator="defined run-level observations",lower=null,upper=null,alpha=null,assumptions=[]}){
 if(value!==null&&!finite(value)&&!(unit==="enum"&&typeof value==="string"))fail("INVALID_METRIC_VALUE");
 if(lower!==null&&!finite(lower)||upper!==null&&!finite(upper)||lower!==null&&upper!==null&&lower>upper)fail("INVALID_INTERVAL");
 const d=passport.get(metric);
 out.push({metric,unit:unit??d?.unit??additional[metric]??"native",denominator,scope,kind:value===null&&lower===null&&upper===null?"undefined":kind,value,lower,upper,alpha,assumptions,sources:Array.isArray(source)?source:[source]});
}
const esc=k=>String(k).replaceAll("~","~0").replaceAll("/","~1");
function addStats(out,stat,metric,scope,path,{lo="ci95_low",hi="ci95_high",unit,assumptions=[]}={}){
 if(!stat||!Number.isSafeInteger(stat.n)||stat.n<0||!Object.hasOwn(stat,"mean"))fail("INVALID_SOURCE");
 const s={...scope,runs:stat.n};
 fact(out,{metric,scope:s,value:stat.mean,source:path+"/mean",unit,assumptions});
 if(finite(stat[lo])&&finite(stat[hi]))fact(out,{metric,scope:s,value:null,lower:stat[lo],upper:stat[hi],alpha:.05,kind:"confidence_interval",source:[path+"/"+lo,path+"/"+hi],unit,assumptions:[...assumptions,"Pointwise interval; not simultaneous."]});
}
function assertFields(r,reconstructed,keys){
 for(const k of keys)if(!Object.hasOwn(r,k)||!Object.hasOwn(reconstructed,k)||!same(r[k],reconstructed[k]))fail("SOURCE_AUDIT_FAILED");
}
export function extractExtendedE1(r,out,limitations){
 if(r.modelVersion!==TRUST_MODEL_VERSION||r.partial!==false||!Number.isSafeInteger(r.completed_tasks)||r.completed_tasks<1||r.completed_tasks!==r.requested_tasks)fail("INCOMPLETE_SOURCE");
 const campaign=Array.isArray(r.raw_tasks);
 let plan,completed,mode;
 if(campaign){
  mode=r.stage==="pilot_only"?"e1_pilot":"e1_campaign";
  plan=makePlan({action:mode,config:r.configuration,scenario:r.scenario,pilotRuns:r.requested_tasks,protocol:r.protocol});
  completed=r.raw_tasks;
  if(completed.length!==plan.total||r.completed_tasks!==plan.total)fail("INCOMPLETE_SOURCE");
 }else{
  mode=r.mode;
  if(!["one_factor","factorial","ablation",...P2_MODES].includes(mode)||!Array.isArray(r.raw_runs))fail("UNSUPPORTED_E1_RESULT");
  const p=r.p2?.protocol;
  const p2=p?{factors:p.factors,repeats:p.repeats,blocks:p.blocks,bootstrap:p.bootstrap,scope:p.scope,metric:p.metric,limits:p.limits,...(mode==="grid_p2"?{axisValues:p.levels}:{}),...(mode==="confirm_p2"?{discoverySeed:p.discoverySeed,candidates:p.points.map(x=>x.values)}:{})}:undefined;
  plan=makePlan({action:"sensitivity",config:r.configuration,scenario:r.scenario,sensitivity_mode:mode,sweep_factor:r.sweep_factor,sweep_values:r.sweep_values,factor_ranges:r.factor_ranges,p2});
  const groupKey=(row)=>JSON.stringify([mode==="ablation"?row.arm_id:mode==="one_factor"?row.sweep_value:row.design_index,row.run]);
  const taskKey=t=>JSON.stringify([mode==="ablation"?t.arm.id:t.index,t.run]);
  const groups=new Map();
  for(const row of r.raw_runs){
   const key=groupKey(row),g=groups.get(key)??[];g.push(row);groups.set(key,g);
  }
  if(plan.total!==r.completed_tasks||groups.size!==plan.total||r.raw_runs.length!==plan.total*TRUST_METHOD_IDS.length)fail("INCOMPLETE_SOURCE");
  completed=plan.tasks.map(t=>{
   const g=groups.get(taskKey(t));
   if(!g||g.length!==TRUST_METHOD_IDS.length||TRUST_METHOD_IDS.some(m=>g.filter(x=>x.method===m).length!==1))fail("INCOMPLETE_SOURCE");
   if(g.some(x=>x.modelVersion!==TRUST_MODEL_VERSION||x.completed_steps!==t.c.n_steps||x.trust_model!==t.c.trust_model||x.isolation_enabled!==t.c.isolation_enabled))fail("SOURCE_AUDIT_FAILED");
   if(mode==="factorial"&&g.some(x=>Object.entries(t.design.values).some(([k,v])=>x["factor_"+k]!==v)))fail("SOURCE_AUDIT_FAILED");
   if(mode==="one_factor"&&g.some(x=>x.n_byzantine!==t.c.n_byzantine))fail("SOURCE_AUDIT_FAILED");
   return {rows:g};
  });
 }
 let rebuilt;try{rebuilt=assembleResult(plan,completed);}catch(e){if(e instanceof GatewayError)throw e;fail("SOURCE_AUDIT_FAILED");}
 const base={scenario:r.scenario??null,baseline:null,method:null,runs:null};
 if(mode==="e1_pilot"){
  assertFields(r,rebuilt,["paired_rmse","mean","sd","n","theorem","integrity"]);
  fact(out,{metric:"pilot_rmse_difference",unit:"native_action",scope:{...base,group:"pilot",runs:r.n},value:r.mean,source:"/mean",assumptions:["M3 minus M4; descriptive pilot, no confirmatory inference."]});
 }else if(mode==="e1_campaign"){
  assertFields(r,rebuilt,["pilot","primary","arms","contrasts","operators","operator_contrasts","operator_interactions","theorem","engineering","acceptance","integrity"]);
  r.arms.forEach((a,i)=>a.summary.forEach((m,j)=>Object.entries(m.metrics).forEach(([metric,s])=>{
   if(passport.has(metric)||Object.hasOwn(additional,metric))addStats(out,s,metric,{...base,group:"campaign_arm",method:m.method,arm:a.id},"/arms/"+i+"/summary/"+j+"/metrics/"+esc(metric));
  })));
  fact(out,{metric:"primary_status",unit:"enum",kind:"exact",scope:{...base,group:"campaign_primary",arm:r.protocol.primaryArm},value:r.primary.status,source:"/primary/status",assumptions:["Native prospective protocol result only; not external acceptance."]});
  r.operator_contrasts.forEach((s,i)=>addStats(out,s,"operator_rmse_difference",{...base,group:"operator_contrast",arm:s.arm,factor:s.factor},"/operator_contrasts/"+i,{unit:"native_action",assumptions:["Off minus on, mean of within-run paired contrasts."]}));
 }else if(P2_MODES.includes(mode)){
  assertFields(r,rebuilt,["p2","shared_runs","paired_runs"]);
  const units={rmse:"native_action",coverage:"fraction",fpr:"fraction",recall:"fraction",gain:"native_action",trim:"fraction",response:passport.get(r.p2.protocol.metric)?.unit??additional[r.p2.protocol.metric]??"native"};
  r.p2.grid.forEach((row,i)=>{
   for(const [metric,s] of Object.entries(row.stats))addStats(out,s,metric,{...base,group:"p2_point",point:row.index,coordinates:row.values,method:r.p2.protocol.scope},"/p2/grid/"+i+"/stats/"+metric,{lo:"low",hi:"high",unit:units[metric],assumptions:metric==="response"?["Response: "+r.p2.protocol.metric]:metric==="gain"?["M3 minus M4 RMSE."]:[]});
   fact(out,{metric:"point_confirmation",unit:"enum",kind:"exact",scope:{...base,group:"p2_point",point:row.index,coordinates:row.values},value:row.confirmed?"confirmed_in_model":"not_confirmed",source:"/p2/grid/"+i+"/confirmed",assumptions:["Conditional on the model and fixed protocol; not external acceptance."]});
  });
  const global=r.p2.global;
  if(global&&Array.isArray(global.indices))global.indices.forEach((row,i)=>{
   for(const k of ["mu","mu_star","sigma","first","total","S1","ST"])if(Object.hasOwn(row,k))fact(out,{metric:"global_"+k,unit:"native",scope:{...base,group:"global_sensitivity",factor:row.factor,method:r.p2.protocol.scope,runs:row.n??null},value:row[k],source:"/p2/global/indices/"+i+"/"+k,assumptions:["Native global sensitivity index; "+global.kind+"; response "+r.p2.protocol.metric+"."]});
  });
 }else{
  const tables=mode==="ablation"?["ablation_rows","ablation_controller_rows"]:["aggregate_points","controller_points","paired_points"];
  assertFields(r,rebuilt,[...tables,"shared_runs","paired_runs",...(mode==="factorial"?["main_effects","interaction_effects","multipleTesting"]:mode==="ablation"?["ablation_contrasts","multipleTesting"]:[])]);
  for(const key of tables)r[key].forEach((row,i)=>{
   for(const [metric,s] of Object.entries(row.statistics??{}))if(passport.has(metric)||Object.hasOwn(additional,metric))addStats(out,s,metric,{...base,group:key,method:row.method??null,point:row.design_index??row.sweep_value??row.n_byzantine??row.arm_id??i},"/"+key+"/"+i+"/statistics/"+esc(metric));
  });
  for(const key of mode==="ablation"?["ablation_contrasts"]:mode==="factorial"?["main_effects","interaction_effects"]:[]){
   r[key].forEach((row,i)=>{
    const metric=row.metric,scope={...base,group:key,method:row.method??row.methodA??null,baseline:row.methodB??null,armA:row.armA??null,armB:row.armB??null,factor:row.factor??null,factors:row.factors??null,runs:row.n_pairs??null};
    const field=key==="ablation_contrasts"?"difference_mean":"effect";
    const unit=passport.get(metric)?.unit??additional[metric]??"native",a=["Signed native contrast; "+(row.definition??"factorial contrast")+"."];
    fact(out,{metric:metric+"_contrast",unit,scope,value:row[field]??null,source:"/"+key+"/"+i+"/"+field,assumptions:a});
    if(finite(row.ci95_low)&&finite(row.ci95_high))fact(out,{metric:metric+"_contrast",unit,scope,value:null,lower:row.ci95_low,upper:row.ci95_high,alpha:.05,kind:"confidence_interval",source:["/"+key+"/"+i+"/ci95_low","/"+key+"/"+i+"/ci95_high"],assumptions:[...a,"Unadjusted interval."]});
    if(finite(row.pHolm))fact(out,{metric:metric+"_pHolm",unit:"p_value",scope,value:row.pHolm,alpha:.05,kind:"adjusted_p",source:"/"+key+"/"+i+"/pHolm",assumptions:["Native planned Holm family; threshold p <= 0.05; "+(r.multipleTesting.pMethod??"assumptions required")]});
   });
  }
 }
 if(r.theorem)for(const k of ["checked","violations","missing","unavailable"])if(finite(r.theorem[k]))fact(out,{metric:"theorem_"+k,unit:"count",kind:"exact",scope:{...base,group:"theorem"},value:r.theorem[k],source:"/theorem/"+k,assumptions:["Observed conditional checks; not proof of a universal theorem."]});
 limitations.push("E1 extended: plan identities and native aggregation reconstructed from archived run records; not an independent rerun of the model. Shared controller and matched differences have distinct scopes. Only registered metrics and selected native contrasts enter this packet.");
 if(mode==="e1_campaign")limitations.push(...(r.limitations??[]));
 return mode;
}
