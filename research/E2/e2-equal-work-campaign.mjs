import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {equalWorkStudy} from "../../gui/src/automaticDecisions/equalWorkMC.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
const [output="equal-work.jsonl",aa="0",bb="128"]=process.argv.slice(2),start=Number(aa),end=Number(bb);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>128||end<=start||fs.existsSync(output))throw Error("Invalid campaign bounds");
// Frozen 4 x 2^5 factorial: prior, rho, drop, informativeness, B, budget.
// Two independent calibrations per cell. All four policies share each one.
for(let i=start;i<end;i++){
 const B=2+(i>>5&1),strong=!!(i>>4&1),u0=strong?.08:.22,u1=strong?.92:.78;
 const c={...EXTRA_DEFAULTS,seed:seedFor(20261210,i),groups:Array(B).fill(3),u:[Array(B).fill(u0),Array(B).fill(u1)],rho:Array(B).fill(i>>2&1?.65:.05),rhoScale:1,drop:i>>3&1?.45:.05,prior:[.01,.05,.2,.4][i%4],m:5000,reps:2,c:1.5,stress:"none",family:"l1",mcVariant:"equalWork",mcN:i>>6&1?4096:2048,workParticles:8,workPilotBlocks:8,workTarget:"joint",rareDefensive:.25,mcProposal:.5,mcExact:true};
 for(let rep=0;rep<c.reps;rep++){const result=equalWorkStudy(c,rep);fs.appendFileSync(output,JSON.stringify({i,c,rep,result})+"\n");}
}
console.log("E2.30_CAMPAIGN "+JSON.stringify({configurations:end-start,calibrations:2*(end-start),methodRuns:8*(end-start)}));
