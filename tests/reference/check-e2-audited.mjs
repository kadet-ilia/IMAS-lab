import fs from "node:fs";
import {spawnSync} from "node:child_process";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {jointCalibration,jointLikelihood} from "../../gui/src/automaticDecisions/jointCalibration.js";
import {observedTables,observedPoint} from "../../gui/src/automaticDecisions/observedCalibration.js";
import {fixedScenarioMinimax} from "../../gui/src/automaticDecisions/dynamicPomdp.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
const r=random(20261130),u=(a,b)=>a+(b-a)*r(),n=(a,b)=>Math.floor(u(a,b+1)),seq=k=>Array.from({length:k},(_,i)=>i),cases=[];
for(let i=0;i<128;i++){
 const shape=[n(2,3),n(2,3)],K=shape[0]*shape[1],counts=seq(2).map(()=>seq(K).map(()=>n(100,3000))),alpha=.05,h=seq(K).map(()=>u(0,1)),a=jointCalibration(shape,counts,alpha);
 cases.push({kind:"joint",input:{shape,counts,alpha,h},actual:a.flatMap(v=>[v.empiricalTV,v.residualUpper,...jointLikelihood(h,v)])});
}
for(let i=0;i<128;i++){
 const hist=seq(2).map(()=>{const a=seq(3).map(()=>n(100,3000)),N=a.reduce((s,v)=>s+v,0),b=n(0,N);return [a,[b,N-b]];}),alpha=.05,T=observedTables(hist,alpha),ix=[n(0,2),n(0,1)];
 cases.push({kind:"observed",input:{hist,alpha,ix},actual:[...T.priorBounds,...observedPoint(EXTRA_DEFAULTS,T,ix)]});
}
for(let i=0;i<128;i++){
 const c={...EXTRA_DEFAULTS,pomdpHorizon:1,pomdpAmbiguity:"fixed",prior:n(1,9)/10,b:3,f:2,d:.2,c:n(4,15)/10,safetyRisk:n(5,15)/10,waitCost:n(0,5)/100,p01:n(1,3)/10,p10:n(1,3)/10,transitionRadius:n(1,4)/100,pomdpAgents:seq(2).map(j=>({name:"A"+j,u0:n(1,4)/10,u1:n(6,9)/10,availability:n(5,10)/10,delay:1,cost:n(0,8)/100,radius:n(1,5)/100}))},v=fixedScenarioMinimax(c);
 cases.push({kind:"fixed",input:{prior:c.prior,b:c.b,f:c.f,d:c.d,c:c.c,safetyRisk:c.safetyRisk,waitCost:c.waitCost,p01:c.p01,p10:c.p10,transitionRadius:c.transitionRadius,pomdpAgents:c.pomdpAgents},actual:[v.minimax]});
}
const p=spawnSync("python",["../research/automatic-decisions/reference/audited_reference.py"],{input:JSON.stringify(cases),encoding:"utf8",maxBuffer:16*1024*1024});
if(p.status!==0)throw Error(p.stderr||p.error||"Independent reference failed");
const result=JSON.parse(p.stdout);
if(result.cases!==cases.length||result.failures.length)throw Error(JSON.stringify(result));
fs.writeFileSync(process.argv[2]||"e2-audited-verification.json",JSON.stringify(result,null,2));console.log("E2_AUDITED_REFERENCE "+JSON.stringify(result));
