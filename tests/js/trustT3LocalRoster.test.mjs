import test from "node:test";
import assert from "node:assert/strict";
import {localRosterT3,plannedRosterT3} from "../../gui/src/trustT3/localRoster.js";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
const agents=Array.from({length:10},(_,i)=>"a"+i),domains=agents.map((_,i)=>Math.floor(i/5));
const roster=plannedRosterT3(agents,domains,4,1);
test("fixed domains retain global fault budget and reject undersized or duplicate rosters",()=>{
 assert.equal(roster.a0.length,4);assert.ok(roster.a0.every(x=>Number(x.slice(1))<5));assert.throws(()=>plannedRosterT3(agents,domains,4,2));
 assert.throws(()=>localRosterT3(agents,{...roster,a0:["a1","a1","a2","a3"]},{groups:4,badBound:1}));
});
function make(raw=roster,group=e=>e.observer){return createT3Policy({agents,contexts:["x"],model:{horizon:80},policy:{badBound:1,qualificationMode:"sequential",detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:4,contextObserverRoster:raw,contextProfiles:{nominal:.9}},verifyEvidence:e=>({verified:true,group:group(e)}),verifyRecovery:()=>false,verifyContext:()=>true});}
const events=t=>agents.flatMap(a=>agents.filter(b=>a!==b).map(b=>({eventId:t+":"+a+":"+b,tick:t,observer:a,target:b,context:"x",weight:1,q:.99})));
const context=t=>[{tick:t,context:"x",profile:"nominal"}];
test("local roster ignores out-of-roster evidence and qualifies on fixed local groups",()=>{const p=make();let r;for(let t=1;t<=60;t++)r=p.advance(events(t),[],context(t));assert.ok(r.results.every(x=>x.eligible&&x.groups===4&&x.rosterSize===4));assert.equal(r.rejected.invalid,50);assert.equal(p.contextConfig.profiles.nominal,.675);});
test("local provenance must match registered identity; roster is snapshotted",()=>{const raw=Object.fromEntries(Object.entries(roster).map(([k,v])=>[k,[...v]])),p=make(raw,e=>e.observer==="a1"?"a2":e.observer);raw.a0[0]="a9";assert.equal(p.policy.contextObserverRoster.a0[0],"a1");const r=p.advance(events(1),[],context(1));assert.equal(r.results[0].groups,3);assert.ok(!r.results[0].eligible);});
