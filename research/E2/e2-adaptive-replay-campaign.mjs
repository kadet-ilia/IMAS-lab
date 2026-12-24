// Frozen small independent-replay campaign. Both null and alternative.
import fs from "node:fs";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {detectorStudy} from "../../gui/src/automaticDecisions/adaptiveDetectors.js";
import {seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
const output=process.argv[2]??"adaptive-replay.jsonl";
if(fs.existsSync(output))throw Error("Refusing to overwrite "+output);
for(let i=0;i<128;i++){
 const B=2+(i>>2&1),groups=Array(B).fill(2+(i>>3&1)),strong=!!(i>>4&1);
 const c={...EXTRA_DEFAULTS,seed:seedFor(20261222,i),groups,u:[groups.map(()=>strong?.06:.22),groups.map(()=>strong?.94:.78)],rho:groups.map(()=>i>>5&1?.65:.05),rhoScale:1,prior:i>>6&1?.25:.55,drop:.2,steps:180,window:40,shortWindow:10,delay:1+(i%4)*2,updateEvery:5,changeAt:.25,adaptiveMinN:5,adaptiveTargetRadius:2,adaptiveDriftTV:0,detectorGateN:20,detectorMinGain:0,detectorNullRuns:9,detectorRunCap:8,detectorHazard:.05,detectorSlack:.025,alarmAlpha:.2,adaptiveReps:1,family:"l1",detectorStress:["step","gradual","variance","recurrent"][i%4]};
 const records=[0,.9].map(shift=>detectorStudy(c,{kind:"weighted",rep:0,shift}));
 fs.appendFileSync(output,JSON.stringify({i,c,records})+"\n");
}
console.log("E2.35_ADAPTIVE_FIXTURES 128 configurations; 256 units");
