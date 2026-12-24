// Frozen before computation. 128 distinct deterministic configurations,
// low/high node budget, same model and grid. No redundant MC repeats.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {SAFE_DEFAULTS} from "../../gui/src/automaticDecisions/safeDecision.js";
import {LONG_DEFAULTS,longPomdp} from "../../gui/src/automaticDecisions/longPomdp.js";
import {resourcePomdp} from "../../gui/src/automaticDecisions/resourcePomdp.js";
export const ROOT=20261259;
export function config(i,control=false){
 const seed=seedFor(ROOT,(control?90000:0)+i),r=random(seedFor(seed,11)),H=[3,8,16,30][i%4],N=1+(i>>2)%3,shift=[0,.04,.12,.25][(i>>4)%4],q=1+(i>>3)%4;
 const agents=Array.from({length:N},(_,j)=>({name:"A"+(j+1),u0:.025+.30*r(),u1:.64+.33*r(),availability:.75+.24*r(),regimeAvailability:[.9,.45+.5*r()],delay:1+j%2,cost:.006+.065*r(),radius:.02+.07*r(),units:1+j%2,quota:1+(i+j)%3,capacity:2+j,initialTokens:1+j,refill:j%2,cooldown:j%2,initialBusy:0,busy:j===0&&(i>>5&1)?[[0,1]]:[]}));
 let c={...BASE,...SAFE_DEFAULTS,...LONG_DEFAULTS,seed,experiment:"pomdp",pomdpAmbiguity:"long",pomdpHorizon:H,pomdpResourceDepth:3,pomdpControlNodes:12000,pomdpTolerance:.01,pomdpRepeat:true,pomdpResourceBudget:1+(i>>2)%6,pomdpResourceQueries:q,pomdpRegimePrior:.25+.5*r(),pomdpRegimeRadius:[0,.15,.3][(i>>2)%3],pomdpRegime01:i%2?.12:0,pomdpRegime10:i%2?.18:0,prior:.12+.76*r(),p01:.006+.05*r(),p10:.025+.14*r(),transitionRadius:.01,pomdpAgents:agents,waitCost:.003+.035*r(),b:3+3*r(),f:1+2*r(),d:.05+.12*r(),c:1.25,safetyRisk:.9,safeRiskCap:.9,safeAction0:true,safeAction1:true,safeMinDelivered:shift===0?0:1,pomdpIntervention:!!(i>>3&1),pomdpControlP01:.01,pomdpControlP10:.65,pomdpControlRadius:.02,pomdpControlDelay:1,pomdpControlCost:.08+.18*r(),longShift:shift,longGrid:16,longNodes:800,longExact:true};
 if(!control)return c;
 return {...c,pomdpHorizon:i===3?30:i===6?8:3,pomdpResourceBudget:i===1?0:4,pomdpResourceQueries:i===1?0:3,pomdpRegimePrior:.5,pomdpRegimeRadius:i===5?.5:0,pomdpRegime01:0,pomdpRegime10:0,prior:.5,p01:0,p10:0,transitionRadius:0,waitCost:0,b:1,f:1,d:0,c:.5,safetyRisk:.5,safeRiskCap:.5,safeAction0:i!==2,safeAction1:i!==2,safeMinDelivered:0,pomdpIntervention:false,longShift:i===4?1:0,pomdpAgents:[{name:"A",u0:i===7?.5:0,u1:i===7?.5:1,availability:i===5?0:1,delay:1,cost:.02,radius:0,units:1,quota:3,capacity:2,initialTokens:2,refill:1,cooldown:i===6?2:0,busy:i===6?[[0,1]]:[]}],longGrid:16,longNodes:800};
}
function checks(r){
 const l=r.long,tol=1e-7;
 if(r.lowerBound>r.upperBound+tol||l.oracleLower+tol<l.perfectLower||r.summary[3].upperRisk>Math.min(...r.summary.slice(0,3).map(v=>v.upperRisk))+tol)throw Error("Invalid bounds");
 if(r.summary.some(v=>v.unsafe>tol||v.stressUnsafe>tol||v.maxTime>r.appliedModel.pomdpHorizon||v.maxQueries>r.appliedModel.pomdpResourceQueries||v.maxUnits>r.appliedModel.pomdpResourceBudget))throw Error("Unsafe branch");
 for(const s of l.searches){
  if(s.nodes>r.appliedModel.longNodes||s.history.some((v,i)=>i&&(v.lower<s.history[i-1].lower-tol||v.upper>s.history[i-1].upper+tol)))throw Error("Nonmonotone scalar bounds");
 }
 if(l.status==="exact"&&r.optimalityGap>tol)throw Error("Exact gap");
}
export function runConfig(i,control=false){
 const c=config(i,control),small=longPomdp({...c,longNodes:100}),large=longPomdp(c);
 [small,large].forEach(checks);
 if(large.upperBound>small.upperBound+1e-7||large.lowerBound<small.lowerBound-1e-7)throw Error("Larger node budget worsened bounds");
 let legacy=null;
 if(!control&&c.longShift===0){
  const old=resourcePomdp({...c,pomdpAmbiguity:"resources",pomdpResourceDepth:3});
  legacy={lower:old.lowerBound,upper:old.upperBound,gap:old.optimalityGap,status:old.resources.status,depth:old.resources.depth};
  if(large.lowerBound>legacy.upper+1e-7||legacy.lower>large.upperBound+1e-7)throw Error("Same-model bounds disjoint");
 }
 if(control){
  const expected=[.02,.5,.5,.02,null,.5,.02,.5][i];
  if(expected!==null&&Math.abs(large.upperBound-expected)>1e-7)throw Error("Control optimum mismatch: "+i+" "+large.upperBound);
  if(i===2&&large.summary.some(v=>v.coverage>1e-10))throw Error("Technical refusal bypassed");
  if(i===6&&large.long.initialEligibility[0].eligible)throw Error("Calendar bypassed");
 }
 return {i,control,small,large,legacy};
}
const sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>sum(a)/a.length;
export function compact(row){
 const pack=r=>({H:r.appliedModel.pomdpHorizon,shift:r.appliedModel.longShift,lower:r.lowerBound,upper:r.upperBound,gap:r.optimalityGap,perfectLower:r.long.perfectLower,oracleLower:r.long.oracleLower,nodes:r.states,status:r.long.status,summary:r.summary,selected:r.long.selected});
 return {i:row.i,control:row.control,small:pack(row.small),large:pack(row.large),legacy:row.legacy};
}
export function summarize(rows){
 const agg=a=>{
  const n=a.length,s=a.map(v=>v.small),l=a.map(v=>v.large),legacy=a.filter(v=>v.legacy),eps=1e-7;
  return {configurations:n,units:2*n,meanLowerSmall:mean(s.map(v=>v.lower)),meanUpperSmall:mean(s.map(v=>v.upper)),meanGapSmall:mean(s.map(v=>v.gap)),meanLowerLarge:mean(l.map(v=>v.lower)),meanUpperLarge:mean(l.map(v=>v.upper)),meanGapLarge:mean(l.map(v=>v.gap)),meanOracleLift:mean(l.map(v=>v.oracleLower-v.perfectLower)),meanSearchLift:mean(l.map(v=>v.lower-v.oracleLower)),oracleStrictlyImproved:l.filter(v=>v.oracleLower>v.perfectLower+eps).length,gapReduced:a.filter(v=>v.small.gap>v.large.gap+eps).length,upperReduced:a.filter(v=>v.small.upper>v.large.upper+eps).length,lowerRaised:a.filter(v=>v.large.lower>v.small.lower+eps).length,exact:l.filter(v=>v.status==="exact").length,tolerance:l.filter(v=>v.gap<=.01+eps).length,meanNodesSmall:mean(s.map(v=>v.nodes)),meanNodesLarge:mean(l.map(v=>v.nodes)),meanSelectedLoss:mean(l.map(v=>v.summary[3].loss)),meanSelectedCoverage:mean(l.map(v=>v.summary[3].coverage)),meanSelectedQueries:mean(l.map(v=>v.summary[3].queries)),selectedBeatsOne:l.filter(v=>v.summary[3].upperRisk<v.summary[1].upperRisk-eps).length,selectedBeatsNominal:l.filter(v=>v.summary[3].upperRisk<v.summary[2].upperRisk-eps).length,legacy:legacy.length?{n:legacy.length,meanOldGap:mean(legacy.map(v=>v.legacy.gap)),meanNewGap:mean(legacy.map(v=>v.large.gap)),newGapBetter:legacy.filter(v=>v.large.gap<v.legacy.gap-eps).length,newGapWorse:legacy.filter(v=>v.large.gap>v.legacy.gap+eps).length,newUpperBetter:legacy.filter(v=>v.large.upper<v.legacy.upper-eps).length,newUpperWorse:legacy.filter(v=>v.large.upper>v.legacy.upper+eps).length}:null};
 };
 const groups=[...new Set(rows.map(r=>r.large.H))].sort((a,b)=>a-b);
 return {seed:ROOT,overall:agg(rows),byH:groups.map(H=>({H,...agg(rows.filter(v=>v.large.H===H))}))};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [out="e247-results",aa="0",bb="128",mode="campaign"]=process.argv.slice(2),a=Number(aa),b=Number(bb),control=mode==="controls";
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>(control?8:128)||!["campaign","controls"].includes(mode))throw Error("Invalid campaign bounds");
 fs.mkdirSync(out,{recursive:true});const rows=[];
 for(let i=a;i<b;i++){const r=runConfig(i,control);fs.writeFileSync(path.join(out,"run-"+i+".json"),JSON.stringify(r));rows.push(compact(r));console.log("E2.47 CONFIG "+i);}
 fs.writeFileSync(path.join(out,"compact.json"),JSON.stringify(rows));const summary=summarize(rows);fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(summary,null,2));console.log("E2.47 SUMMARY "+JSON.stringify(summary));
}
