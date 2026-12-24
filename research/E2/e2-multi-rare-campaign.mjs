// Frozen 128 configurations, four independent calibration/pilot/final
// repetitions each. All six methods use the same calibration and target.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {MR_DEFAULTS,MR_METRICS,MR_METHODS,multiRareStudy} from "../../gui/src/automaticDecisions/multiRareMC.js";
export const ROOT=20261263;
export function config(i,control=false){
 const seed=seedFor(ROOT,(control?90000:0)+i),r=random(seedFor(seed,11)),B=2+(i>>2)%3,groups=Array.from({length:B},(_,j)=>1+(i+j)%3),stress=["none","drift","mnar","biasedMask","contamination"][i%5];
 const c={...BASE,...MR_DEFAULTS,mcVariant:"multiRare",seed,reps:4,groups,u:[groups.map(()=>.015+.20*r()),groups.map(()=>.78+.21*r())],rho:groups.map(()=>[0,.01,.08,.25][(i>>3)%4]*r()),rhoScale:1,prior:[.025,.1,.35,.7][i%4],m:[8000,20000,50000,100000][(i>>4)%4],drop:[0,.08,.25,.5][(i>>1)%4],stress,eta:stress==="none"?0:.03+.22*r(),family:"l1",alpha:.05,b:2+3*r(),f:1+2*r(),d:.04+.12*r(),c:.65+.75*r(),mcN:2000,mrPilot:400,mrGrid:4,mrTilt:[.5,1,1.5,2][(i>>5)%4],mrDefensive:[.15,.25][(i>>6)%2],mcAlpha:.05,mcExact:true,mrAudit:true};
 if(!control)return c;
 const base={...c,groups:[1],u:[[0],[1]],rho:[0],prior:.5,m:100000,drop:0,stress:"none",eta:0,b:1,f:1,d:0,c:.5,reps:1,mcN:1000,mrPilot:200,mrTilt:1.5,mrDefensive:.2};
 if(i===1)return {...base,drop:1};
 if(i===2)return {...base,drop:1,prior:.1};
 if(i===3)return {...base,drop:1,prior:.9};
 if(i===4)return {...base,mrDefensive:1,u:[[.15],[.85]],prior:.3,c:1};
 if(i===5)return {...base,mrTilt:0,groups:[2,2],u:[[.1,.2],[.9,.8]],rho:[.05,.05],prior:.1,c:1};
 if(i===6)return {...base,drop:1,prior:.0001};
 if(i===7)return {...base,groups:[2,3],u:[[.1,.2],[.9,.8]],rho:[.1,.1],stress:"mnar",eta:.6,drop:.3,c:1};
 return base;
}
export function runConfig(i,control=false){
 const c=config(i,control),records=[];
 for(let rep=0;rep<c.reps;rep++){
  const r=multiRareStudy(c,rep);
  if(r.summary.length!==6||r.trace.length!==24||r.summary.some(v=>v.N+v.pilotN!==c.mcN||v.totalGroupDraws!==c.mcN*c.groups.length)||r.pilot.rows[0].plan.r!==1||r.pilot.selected.some(p=>p.r<c.mrDefensive-1e-10))throw Error("Invalid accounting");
  const e=1e-8,truth=r.truth.truth;
  if(r.pilot.rows[r.pilot.selected[2].id].worst>1+e||r.pilot.rows[r.pilot.selected[3].id].total>1+e)throw Error("Pilot criterion worsened");
  if(r.trace.some(v=>!Number.isFinite(v.estimate)||!Number.isFinite(v.exactMSE)||v.low<0||v.high<v.low||v.width<0||v.high> (v.metric==="loss"?r.model.L:1)+e))throw Error("Invalid interval");
  if(control){
   const expected=[[0,0,0,0],[0,0,.5,1],[1,0,.1,0],[0,1,.1,0],null,null,[1,0,.0001,0],null][i];
   if(expected&&truth.some((v,j)=>Math.abs(v-expected[j])>e))throw Error("Analytic truth "+i+": "+JSON.stringify(truth));
   if(i===4){for(const p of r.pilot.selected)if(Math.abs(p.r-1)>e)throw Error("Defense=1");for(let k=2;k<6;k++)if(r.truth.variance[k].some((v,j)=>Math.abs(v-r.truth.variance[1][j])>e))throw Error("Equal proposal variance");}
   if(i===1&&r.pilot.active.slice(0,2).some(Boolean))throw Error("Zero event signal");
   if(i===5){for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++)if(r.model.q[x][g].some((p,j)=>Math.abs(p-r.model.alt[x][g][j])>e))throw Error("Zero tilt");}
   if(i===6&&r.trace.filter(v=>v.metric==="fn").some(v=>v.high<=0))throw Error("False zero certification");
  }
  records.push(r);
 }
 return {i,control,records};
}
export function compact(z){
 return {i:z.i,control:z.control,records:z.records.map(r=>({stress:r.appliedModel.stress,B:r.appliedModel.groups.length,truth:r.truth.truth,pilotActive:r.pilot.active,plans:r.summary.map(v=>v.plan),trace:r.trace.map(({intervals,...v})=>v),events:r.summary.map(v=>[v.fnEvents,v.fpEvents]),work:r.summary.map(v=>v.totalGroupDraws)}))};
}
const sum=a=>a.reduce((s,v)=>s+v,0),avg=a=>a.length?sum(a)/a.length:null;
function metrics(rows){
 const flat=rows.flatMap(v=>v.records),T=flat.length;
 const methods=MR_METHODS.map((policy,k)=>{
  const data=flat.flatMap(v=>v.trace.filter(r=>r.kind===k)),byMetric=MR_METRICS.map(metric=>{
   const a=data.filter(v=>v.metric===metric),b=flat.map(v=>v.trace.find(z=>z.kind===1&&z.metric===metric)),positive=a.map((v,i)=>[v,b[i]]).filter(([v,w])=>w.exactMSE>1e-20),rare=a.map((v,i)=>[v,b[i]]).filter(([v,w])=>v.exact>0&&v.exact<=.01&&w.exactMSE>1e-20);
   return {metric,n:a.length,positive:positive.length,rare:rare.length,meanExactMSE:avg(a.map(v=>v.exactMSE)),meanSquaredError:avg(a.map(v=>v.squaredError)),meanWidth:avg(a.map(v=>v.width)),covered:a.filter(v=>v.covered).length,better:positive.filter(([v,w])=>v.exactMSE<w.exactMSE*(1-1e-8)).length,worse:positive.filter(([v,w])=>v.exactMSE>w.exactMSE*(1+1e-8)).length,ratioMean:avg(positive.map(([v,w])=>v.exactMSE/w.exactMSE)),rareRatioMean:avg(rare.map(([v,w])=>v.exactMSE/w.exactMSE)),rareBetter:rare.filter(([v,w])=>v.exactMSE<w.exactMSE*(1-1e-8)).length};
  });
  const vectors=flat.map(v=>{const a=v.trace.filter(z=>z.kind===k),b=v.trace.filter(z=>z.kind===1),ratios=a.map((z,j)=>b[j].exactMSE>1e-20?z.exactMSE/b[j].exactMSE:null).filter(z=>z!==null);return {ratios,all:ratios.length>0&&ratios.every(z=>z<=1+1e-8)&&ratios.some(z=>z<1-1e-8),anyWorse:ratios.some(z=>z>1+1e-8),worst:ratios.length?Math.max(...ratios):null};});
  return {policy,kind:k,byMetric,simultaneouslyBetter:vectors.filter(v=>v.all).length,anyWorse:vectors.filter(v=>v.anyWorse).length,meanWorstRatio:avg(vectors.map(v=>v.worst).filter(v=>v!==null)),jointCoverage:flat.filter(v=>v.trace.filter(z=>z.kind===k).every(z=>z.covered)).length,fnHits:sum(flat.map(v=>v.events[k][0])),fpHits:sum(flat.map(v=>v.events[k][1]))};
 });
 return {configurations:rows.length,units:T,methodRuns:T*6,groupDraws:sum(flat.flatMap(v=>v.work)),jointCoveredUnits:flat.filter(v=>v.trace.every(z=>z.covered)).length,jointCoveredConfigurations:rows.filter(v=>v.records.every(r=>r.trace.every(z=>z.covered))).length,zeroTruth:MR_METRICS.map((metric,j)=>({metric,count:flat.filter(v=>v.truth[j]===0).length})),rareTruth:MR_METRICS.slice(0,2).map((metric,j)=>({metric,count:flat.filter(v=>v.truth[j]>0&&v.truth[j]<=.01).length})),missingPilot:MR_METRICS.map((metric,j)=>({metric,count:flat.filter(v=>!v.pilotActive[j]).length,positiveTruth:flat.filter(v=>!v.pilotActive[j]&&v.truth[j]>0).length})),methods};
}
export function summarize(rows){return {seed:ROOT,overall:metrics(rows),byStress:[...new Set(rows.map(v=>v.records[0].stress))].map(stress=>({stress,...metrics(rows.filter(v=>v.records[0].stress===stress))})),byHalf:[false,true].filter(h=>rows.some(v=>(v.i>=64)===h)).map(heldOut=>({heldOut,...metrics(rows.filter(v=>(v.i>=64)===heldOut))}))};}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [out="e249-results",aa="0",bb="128",mode="campaign"]=process.argv.slice(2),a=Number(aa),b=Number(bb),control=mode==="controls";
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>(control?8:128)||!["campaign","controls"].includes(mode))throw Error("Invalid campaign bounds");
 fs.mkdirSync(out,{recursive:true});const rows=[];
 for(let i=a;i<b;i++){const r=runConfig(i,control);fs.writeFileSync(path.join(out,"run-"+i+".json"),JSON.stringify(r));rows.push(compact(r));console.log("E2.49 CONFIG "+i);}
 fs.writeFileSync(path.join(out,"compact.json"),JSON.stringify(rows));const z=summarize(rows);fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(z,null,2));console.log("E2.49 SUMMARY "+JSON.stringify(z));
}
