import test from "node:test";
import assert from "node:assert/strict";
import {stepAvailabilityT3} from "../../gui/src/trustT3/availability.js";
import {createContextAuthorityT3} from "../../gui/src/trustT3/contextAuthority.js";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
test("availability diagnostics distinguish loss, quorum, context and restoration",()=>{
 const c={groups:6,badBound:1,contextVerified:true,distinctRoster:true,patience:3};let a=null;
 for(let t=0;t<3;t++)a=stepAvailabilityT3(a,{...c,observed:5});
 assert.equal(a.persistentMissing,true);assert.equal(a.persistentQuorumLoss,false);
 for(let t=0;t<3;t++)a=stepAvailabilityT3(a,{...c,observed:2,contextVerified:false});
 assert.equal(a.persistentQuorumLoss,true);assert.equal(a.persistentContextLoss,true);
 a=stepAvailabilityT3(a,{...c,observed:6});assert.equal(a.missingStreak,0);assert.equal(a.quorumLossStreak,0);assert.equal(a.contextLossStreak,0);
});
test("policy uses conservative union of independently verified context assertions",()=>{
 const agents=["a","b","c","d","e"],profiles={nominal:.9,degraded:.23},profileSets={uncertain:["nominal","degraded"]};
 const verifyContext=createContextAuthorityT3({scope:"test-run",authorities:["network","platform"],profiles:Object.keys(profiles),profileSets,verifyAssertion:(x,proof)=>proof===x.authority+":"+x.tick+":"+x.profile});
 const p=createT3Policy({agents,contexts:["x"],model:{horizon:80},policy:{badBound:1,qualificationMode:"sequential",detectorMode:"contextual",contextDetectorMethod:"eprocess",contextStatistic:"sparseMean",contextExpectedGroups:4,contextProfiles:profiles,contextProfileSets:profileSets},verifyEvidence:e=>({verified:true,group:e.observer}),verifyRecovery:()=>false,verifyContext});
 const records=(t,profile)=>[{tick:t,context:"x",profile,proof:{assertions:[{authority:"network",profile:"degraded",proof:"network:"+t+":degraded"},{authority:"platform",profile:"nominal",proof:"platform:"+t+":nominal"}]}}];
 const r=p.advance([],[],records(1,"nominal"));assert.ok(r.results.every(x=>!x.contextVerified&&!x.eligible));
 const s=p.advance([],[],records(2,"uncertain"));assert.ok(s.results.every(x=>x.contextVerified&&Math.abs(x.detector.baseline-.1725)<1e-12&&!x.eligible&&x.detectorQuality===1));
 for(let t=3;t<=5;t++)p.advance([],[],records(t,"uncertain"));
 const u=p.advance([],[],records(6,"uncertain"));assert.ok(u.results.every(x=>x.availability.persistentQuorumLoss&&!x.detector.latched&&!x.eligible));
});
