import fs from "node:fs";
import {BASE} from "../../gui/src/automaticDecisions/extendedModel.js";
import {ROBUST_DEFAULTS} from "../../gui/src/automaticDecisions/robustnessResults.js";
import {RP2_DEFAULTS,robustP2Plan,evaluateRobustP2,summarizeRobustP2} from "../../gui/src/automaticDecisions/robustnessP2.js";
const base={...BASE,...ROBUST_DEFAULTS,...RP2_DEFAULTS,groups:[2,2],u:[[.1,.2],[.8,.9]],rho:[.2,.3],seed:1234,m:300,reps:6,rpLevels:3,stress:"compoundP2"};
const cases=[{...base,rpFactorA:"drift",rpFactorB:"mnar",rpMonitor:true,rpAuditN:20000},{...base,rpFactorA:"cross",rpFactorB:"contamination",rpFactorC:"biasedMask",rpLevels:2,rpFamilyMode:"all",reps:3}];
const reports=cases.map(config=>{const plan=robustP2Plan(config),records=plan.map(u=>evaluateRobustP2(config,u));return {config,result:summarizeRobustP2(config,records,plan).rp2};});
fs.writeFileSync(process.argv[2]??"e2-robustness-p2.json",JSON.stringify(reports,null,2));console.log(JSON.stringify(reports.map(({result:r})=>({units:r.completedUnits,cells:r.cells.length,extrema:r.worst.length*4,intervals:r.simultaneousFamily}))));
