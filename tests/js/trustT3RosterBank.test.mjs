import test from "node:test";
import assert from "node:assert/strict";
import {createResearchRosterBankT3} from "../../gui/src/trustT3/rosterBank.js";
const agents=Array.from({length:7},(_,i)=>"a"+i);
const roster=(n,offset=0)=>Object.fromEntries(agents.map(a=>{const b=agents.filter(x=>x!==a);return [a,[...b.slice(offset),...b.slice(0,offset)].slice(0,n)];}));
const rosters=[{id:"global",groups:6,roster:roster(6)},{id:"local",groups:4,roster:roster(4)}];
const cfg={agents,rosters,model:{horizon:100,systemRisk:.05},policy:{badBound:1,qualificationMode:"sequential",detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextProfiles:{nominal:.9}},verifyEvidence:e=>({verified:true,group:e.observer}),verifyContext:()=>true};
function step(p,t,q=()=>1,filter=()=>true){
 const e=agents.flatMap(a=>agents.filter(b=>a!==b&&filter(a,b)).map(b=>({eventId:t+":"+a+":"+b,tick:t,observer:a,target:b,context:"decision",q:q(a,b),weight:1})));
 return p.advance(e,[],[{tick:t,context:"decision",profile:"nominal"}]);
}
test("bank risk is additive and every roster has its own qualification",()=>{const p=createResearchRosterBankT3(cfg);assert.equal(p.passport.members.reduce((s,r)=>s+r.risk,0),.05);assert.equal(p.passport.members[0].qualification.risk,.0125);assert.equal(p.passport.members[1].qualification.risk,.0125);assert.equal(p.passport.operationalAuthorization,false);});
test("selection requires own qualification; missing evidence cannot transfer a certificate",()=>{const p=createResearchRosterBankT3(cfg);let r;for(let t=1;t<=50;t++)r=step(p,t);assert.ok(r.results.every(x=>x.eligible&&x.bank.selected==="global"));r=step(p,51,()=>1,(a,b)=>rosters[1].roster[b].includes(a));assert.ok(r.results.every(x=>x.eligible&&x.bank.selected==="local"));r=step(p,52,()=>1,()=>false);assert.ok(r.results.every(x=>!x.eligible&&x.bank.selected===null));});
test("any roster alarm vetoes all and remains latched",()=>{const p=createResearchRosterBankT3(cfg);let r;for(let t=1;t<=90;t++)r=step(p,t,(a,b)=>b==="a0"?0:1);assert.equal(r.results[0].status,"QUARANTINED");assert.ok(r.results[0].bank.veto);assert.equal(r.results[0].eligible,false);r=step(p,91);assert.equal(r.results[0].status,"QUARANTINED");});
test("invalid library, provenance collisions and poison after partial failure",()=>{assert.throws(()=>createResearchRosterBankT3({...cfg,rosters:[rosters[0],rosters[0]]}));const p=createResearchRosterBankT3({...cfg,verifyEvidence:e=>({verified:true,group:"same"})});assert.ok(step(p,1).results.every(x=>!x.eligible&&x.groups===0));let calls=0;const b=createResearchRosterBankT3({...cfg,verifyContext:()=>{if(++calls===2)throw Error("failure");return true;}});assert.throws(()=>step(b,1));assert.equal(b.tick,0);assert.equal(b.poisoned,true);assert.throws(()=>step(b,1));});
