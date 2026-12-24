// Frozen 512-configuration design. CLI: path start end reps [full|compact]
// 512*30 paired replications is the project campaign; small shards are pilots.
import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {detectorStudy,detectorSummary} from "../../gui/src/automaticDecisions/adaptiveDetectors.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const [output="detector-campaign.jsonl",a="0",b="128",rr="1",detail="compact"]=process.argv.slice(2);
const start=Number(a),end=Number(b),reps=Number(rr);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>512||end<=start||!Number.isInteger(reps)||reps<1||reps>30||!["full","compact"].includes(detail))throw Error("Invalid campaign bounds");
if(fs.existsSync(output))throw Error("Refusing to overwrite "+output);
for(let i=start;i<end;i++){
 const seed=seedFor(20261204,i),r=random(seedFor(seed,923456)),B=2+i%2,groups=Array.from({length:B},()=>2+Math.floor(4*r())),u=[groups.map(()=>.05+.3*r()),groups.map(()=>.7+.29*r())],rho=groups.map(()=>.05+.8*r());
 const c={...EXTRA_DEFAULTS,seed,groups,u,rho,prior:.25+.5*r(),drop:.05+.55*r(),steps:400+100*(i%4),window:80+20*(i%3),shortWindow:20,delay:2+i%15,updateEvery:10,changeAt:.2+.2*r(),shift:.55+.45*r(),adaptiveMinN:15,adaptiveTargetRadius:1.7,adaptiveDriftTV:0,detectorGateN:30,detectorMinGain:0,detectorNullRuns:19,detectorRunCap:12,detectorHazard:.05,detectorSlack:.025,adaptiveReps:reps,experiment:"weighted",adaptiveWindowMode:"detectors",detectorStress:["step","gradual","variance","recurrent"][i%4]};
 const records=[];
 for(let rep=0;rep<reps;rep++)for(const shift of [0,c.shift]){
  const z=detectorStudy(c,{kind:"weighted",rep,shift});
  records.push(z);
 }
 const summary=detectorSummary(c,records).rows;
 const raw=detail==="full"?records:records.map(({events,reference,trace,...z})=>z);
 fs.appendFileSync(output,JSON.stringify({i,c,summary,records:raw})+"\n");
}
console.log("E2.25_CAMPAIGN "+JSON.stringify({start,end,configurations:end-start,reps,pairedUnits:(end-start)*reps*2,detail}));
