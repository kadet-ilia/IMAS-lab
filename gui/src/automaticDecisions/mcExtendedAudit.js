// P2: empirical per-run simultaneous coverage for all five extended modes.
import {advancedMC,bernoulliBounds} from "./advancedMC.js";
import {rareStudy} from "./rareEvents.js";
import {splittingStudy} from "./splittingMC.js";
import {equalWorkStudy} from "./equalWorkMC.js";
import {multiRareStudy} from "./multiRareMC.js";
import {seedFor} from "./extendedModel.js";
import {normalizeMCRow} from "./mcResults.js";
const specs=[["standard",advancedMC],["rare",rareStudy],["splitting",splittingStudy],["equalWork",equalWorkStudy],["multiRare",multiRareStudy]];
const keys=["coverage","loss","miss","false"],cap=k=>k[0].toUpperCase()+k.slice(1);
export function extendedCoverageAudit(config,reps=10,alphaAudit=.05){
 if(!Number.isInteger(reps)||reps<1||reps>500||!(alphaAudit>0&&alphaAudit<1))throw Error("Некорректный план расширенного аудита");
 if(reps*config.mcN*5>5000000)throw Error("Превышен бюджет расширенного аудита");
 const records=[],summary=[];
 for(let i=0;i<specs.length;i++){
  const [variant,run]=specs[i];
  for(let rep=0;rep<reps;rep++){
   // Each repeat audits the nominal within-run confidence family, not a series
   // already Bonferroni-adjusted over all outer audit repeats.
   const c={...config,stress:"none",eta:0,mcExact:true,reps:1,seed:seedFor(config.seed,750000+i*reps+rep)};
   const r=run(c,0),raw=variant==="standard"?r.trace:r.summary,rows=raw.map(v=>normalizeMCRow(v,c.prior,variant));
   const checked=rows.flatMap(v=>keys.map(k=>[v[k+"Low"],v[k+"High"],v["exact"+cap(k)]]));
   if(!checked.length||checked.some(a=>!a.every(Number.isFinite)))throw Error("Отсутствует исходный интервал или эталон: "+variant);
   records.push({variant,rep,config:c,covered:checked.every(([lo,hi,e])=>lo-1e-12<=e&&e<=hi+1e-12),checks:checked.length,summary:r.summary,trace:variant==="standard"?r.trace:undefined,counts:r.counts});
  }
  const a=records.filter(r=>r.variant===variant),hits=a.filter(r=>r.covered).length;
  summary.push({variant,hits,reps,rate:hits/reps,interval:bernoulliBounds(hits,reps,alphaAudit/specs.length)});
 }
 return {config,reps,alphaAudit,records,summary,scope:"Nominal synthetic law; outer audit of within-run combined intervals; conditional on each run calibration/pilot. No claim for individual alternative interval families or stressed laws."};
}
