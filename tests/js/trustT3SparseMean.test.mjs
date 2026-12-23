import test from "node:test";
import assert from "node:assert/strict";
import {sparseMeanT3} from "../../gui/src/trustT3/sparseMean.js";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
import {createSequential,stepSequential} from "../../gui/src/trustT3/sequential.js";
test("arbitrary hidden values and corrupt subsets are covered by partial identification",()=>{
 const design={groups:5,badBound:2};
 for(let mask=0;mask<32;mask++){
  const full=[0,.2,.4,.7,1],observed=full.filter((_,i)=>mask&(1<<i)),r=sparseMeanT3(observed,design);
  assert.ok(r.detectorUpper>=full.reduce((a,b)=>a+b,0)/5-1e-12);
  assert.ok(r.admissionLowerMedian<=.4+1e-12);
  for(let corrupt=0;corrupt<32;corrupt++){
   const h=full.filter((_,i)=>!(corrupt&(1<<i)));if(h.length<3)continue;
   const mu=h.reduce((a,b)=>a+b,0)/h.length;assert.ok(mu>=r.lower-1e-12&&mu<=r.upper+1e-12);
  }
 }
});
test("empty and complete roster endpoints are explicit",()=>{
 const d={groups:5,badBound:1},a=sparseMeanT3([],d),b=sparseMeanT3([.8,.8,.8,.8,.8],d);
 assert.equal(a.detectorUpper,1);assert.equal(a.admissionLowerMedian,0);assert.equal(a.quorum,false);assert.equal(a.available,false);
 assert.equal(b.detectorUpper,b.mean);assert.equal(b.admissionLowerMedian,.8);assert.equal(b.quorum,true);
 assert.throws(()=>sparseMeanT3([NaN],d));assert.throws(()=>sparseMeanT3(Array(6).fill(0),d));
});
const agents=["a","b","c","d","e","f","g"];
function policy(shared=false){return createT3Policy({agents,contexts:["x"],model:{horizon:80},policy:{badBound:1,qualificationMode:"sequential",detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:6,contextProfiles:{nominal:.9,degraded:.23}},verifyEvidence:e=>({verified:true,group:shared&&e.observer==="b"?"a":e.observer}),verifyRecovery:()=>false,verifyContext:()=>true});}
const events=(t,exclude=[])=>agents.flatMap(a=>agents.filter(b=>a!==b&&!exclude.includes(a)).map(b=>({eventId:t+":"+a+":"+b,tick:t,observer:a,target:b,context:"x",weight:1,q:.99})));
const profile=t=>[{tick:t,context:"x",profile:"nominal"}];
test("sparse policy qualifies with a missing observer but no quorum means no admission",()=>{
 const p=policy();let r;for(let t=1;t<=60;t++)r=p.advance(events(t,["b"]),[],profile(t));
 const a=r.results.find(x=>x.target==="a");assert.equal(a.eligible,true);assert.equal(a.meanEvidence.missing,1);assert.ok(a.detectorQuality>.99);
 r=p.advance([],[],profile(61));assert.ok(r.results.every(x=>!x.eligible&&x.detectorQuality===1));
});
test("duplicate provenance never creates a sparse roster or grants admission",()=>{
 const p=policy(true);for(let t=1;t<=40;t++){const r=p.advance(events(t),[],profile(t));assert.ok(r.results.every(x=>!x.eligible&&!x.distinctRoster&&x.detectorQuality===1));}
});
test("missing context blocks sparse admission even with excellent observations",()=>{
 const p=policy();let r;for(let t=1;t<=60;t++)r=p.advance(events(t),[],profile(t));
 assert.ok(r.results.every(x=>x.eligible));r=p.advance(events(61));assert.ok(r.results.every(x=>!x.eligible&&x.detectorQuality===null));
});
test("consecutive recovery triggers spend an episode only after persistent good quality",()=>{
 const c={horizon:100,agents:5,maxEpisodes:2,revocationPatience:3,minSamples:5,restartAfterGood:true,restartUnqualified:true,restartGoodTicks:3};
 let s=createSequential(c);for(const q of [...Array(10).fill(0),1,0,1,1,0,1,1])s=stepSequential(s,q,c);
 assert.equal(s.episode,1);assert.equal(s.waitingRestart,true);s=stepSequential(s,1,c);
 assert.equal(s.episode,2);assert.equal(s.n,0);s=stepSequential(s,1,c);assert.equal(s.n,1);
});
