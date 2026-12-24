import fs from "node:fs";
import {BASE} from "../../gui/src/automaticDecisions/extendedModel.js";
import {ROBUST_DEFAULTS} from "../../gui/src/automaticDecisions/robustnessResults.js";
import {RP2_DEFAULTS} from "../../gui/src/automaticDecisions/robustnessP2.js";
import {robustnessPowerStudy} from "../../gui/src/automaticDecisions/robustnessPower.js";
const c={...BASE,...ROBUST_DEFAULTS,...RP2_DEFAULTS,groups:[2,2],u:[[.1,.2],[.8,.9]],rho:[.2,.3],seed:20261204,m:300,reps:1};
const result=robustnessPowerStudy(c,2048);
fs.writeFileSync(process.argv[2]??"e2-robustness-power.json",JSON.stringify({config:c,...result},null,2));
console.log(JSON.stringify({N:result.N,units:result.units,cells:result.cells.map(v=>({values:v.values,status:v.status}))}));
