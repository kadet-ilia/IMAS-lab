// Frozen v2 design, distinct from the original short-horizon pilot.
// Factorial crossing: stress (4) x horizon (2) x gate (2) x groups (2)
// x window (2) x independent parameter draws (8) = 512 configurations.
// CLI: output start end reps [full|compact]. Each unit validates its own budget.
import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {detectorStudy,detectorSummary} from "../../gui/src/automaticDecisions/adaptiveDetectors.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const [output="detector-recovery.jsonl",a="0",b="64",rr="1",detail="compact"]=process.argv.slice(2);
const start=Number(a),end=Number(b),reps=Number(rr);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>512||end<=start||!Number.isInteger(reps)||reps<1||reps>30||!["full","compact"].includes(detail))throw Error("Invalid campaign bounds");
if(fs.existsSync(output))throw Error("Refusing to overwrite "+output);
for(let i=start;i<end;i++){
 const seed=seedFor(20261205,i),r=random(seedFor(seed,923456)),B=2+(i>>4&1),groups=Array.from({length:B},()=>2+Math.floor(4*r())),u=[groups.map(()=>.05+.15*r()),groups.map(()=>.80+.15*r())],rho=groups.map(()=>.05+.35*r());
 const c={...EXTRA_DEFAULTS,seed,groups,u,rho,prior:.35+.30*r(),drop:.05+.35*r(),c:1.25+.75*r(),steps:[4000,6000][i>>2&1],window:[400,800][i>>5&1],shortWindow:40,delay:5+Math.floor(21*r()),updateEvery:20,changeAt:.20+.10*r(),shift:.55+.30*r(),adaptiveMinN:80,adaptiveTargetRadius:.65,adaptiveDriftTV:0,detectorGateN:[400,800][i>>3&1],detectorMinGain:0,detectorNullRuns:19,detectorRunCap:12,detectorHazard:.05,detectorSlack:.025,adaptiveReps:1,experiment:"weighted",adaptiveWindowMode:"detectors",detectorStress:["step","gradual","variance","recurrent"][i%4]};
 const L=Math.max(c.b,c.f,c.d,c.c),gateRadius=L*Math.sqrt(Math.log(10/c.alpha)/(2*c.detectorGateN));
 if(c.c-gateRadius<c.detectorMinGain)throw Error("Mathematically impossible gate");
 const records=[];
 for(let rep=0;rep<reps;rep++)for(const shift of [0,c.shift])records.push(detectorStudy(c,{kind:"weighted",rep,shift}));
 const summary=detectorSummary(c,records).rows;
 const raw=detail==="full"?records:records.map(({events,reference,trace,...z})=>z);
 fs.appendFileSync(output,JSON.stringify({i,c,campaignReps:reps,gateRadius,summary,records:raw})+"\n");
}
console.log("E2.25_RECOVERY_CAMPAIGN "+JSON.stringify({start,end,configurations:end-start,reps,pairedUnits:(end-start)*reps*2,detail}));
