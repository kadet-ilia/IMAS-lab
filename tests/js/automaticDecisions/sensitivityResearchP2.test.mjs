import test from "node:test";
import assert from "node:assert/strict";
import {interval,rankEvidence,profileDifferences,rankAgreement,domainEvidence,compareDomains,challengePoints} from "../../../gui/src/automaticDecisions/sensitivityResearch.js";
import {bootstrapIndices,P2_DEFAULTS,p2Plan,evaluateP2,summarizeP2} from "../../../gui/src/automaticDecisions/sensitivityP2.js";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
test("paired rank uses one family, ties split mass, invalid replicates cannot certify",()=>{
 const a=Array.from({length:999},()=>[.8,.4,.1]),r=rankEvidence([.8,.4,.1],a,.05,999);assert.equal(r.leader,0);assert.equal(r.familySize,3);assert.deepEqual(r.topShares,[1,0,0]);assert.ok(r.comparisons.every(x=>x.low>0));
 assert.equal(rankEvidence([.8,.8,.1],a.map(()=>[.8,.8,.1]),.05,999).leader,null);
 assert.equal(rankEvidence([.8,.4,.1],a.slice(0,800),.05,999).status,"undefined");
 assert.equal(interval([1,2],99,.05).low,null);
});
test("paired profile differences retain common bootstrap draw",()=>{
 const a={point:[.7,.3],samples:Array.from({length:99},(_,i)=>[i/100,1-i/100])},b={point:[.8,.2],samples:a.samples.map(r=>[r[0]+.1,r[1]-.1])};
 const d=profileDifferences(a,b,.05,99);assert.ok(Math.abs(d[0].low-.1)<1e-12);assert.ok(Math.abs(d[1].high+.1)<1e-12);
 assert.equal(rankAgreement([1,2,3],[3,2,1]).tau,-1);assert.equal(rankAgreement([1,2,3],[1,2,3]).tau,1);assert.equal(rankAgreement([1,1],[1,1]).tau,null);
});
const plan=[{profile:"base",i:0,points:[{values:{prior:.1}}]},{profile:"base",i:1,points:[{values:{prior:.2}}]}],ids=[3,4,6,7,8,9,10,11],limits={loss:1,coverage:.5,fn:.2,fp:.2};
const rec=(u,f)=>({unit:u,points:[0,1].map(rep=>({tag:"point",rep,comparison:ids.map(method=>({method,loss:.4,coverage:.8,fn:rep?f:0,fp:.1}))}))});
test("domain mean pass can coexist with all-repeat failure, missing cells explicit",()=>{
 const a=domainEvidence(plan,[rec(plan[0],.3)],2,limits);
 assert.equal(a.points[0].meanMethods.length,7);assert.equal(a.points[0].allMethods.length,0);assert.ok(!a.points[0].meanMethods.includes(10));assert.equal(a.points[1].complete,false);assert.equal(a.profiles[0].meanOnly,1);assert.equal(challengePoints(a,6,4).length,1);
 const b=domainEvidence(plan,[rec(plan[0],.1),rec(plan[1],.1)],2,limits);assert.equal(compareDomains(a,b)[0].sameAll,false);assert.equal(compareDomains(a,b)[1].sameAll,null);
});
test("domain rejects duplicate blocks and duplicate repeat IDs",()=>{
 const r=rec(plan[0],.1);assert.equal(domainEvidence(plan,[r,r],2,limits).points[0].complete,false);
 r.points[1].rep=0;assert.equal(domainEvidence(plan,[r],2,limits).points[0].complete,false);
});
test("existing bootstrap exposes rank comparisons without raw samples by default",()=>{
 const a={v:2,noise:.3,h:{1:1.6,2:.4},all:3},e=bootstrapIndices([a,a],2,false,99,.05,12);
 assert.equal(e.rank.comparisons.length,1);assert.equal(e.rank.leader,1);assert.equal(e.rankSamples,undefined);
});
test("full P2 integration emits rank/profile evidence, small plan cannot assert leader",()=>{
 const c={...BASE,...P2_DEFAULTS,groups:[2,2,2],m:40,seed:42,p2N:8,p2R:2,p2Bootstrap:99,experiment:"globalP2",p2Factors:JSON.stringify([{id:"prior",min:.1,max:.6},{id:"drop",min:.1,max:.7}]),p2Alternative:JSON.stringify([{id:"prior",min:.1,max:.6,law:"triangular"},{id:"drop",min:.1,max:.7}])};
 const p=p2Plan(c),r=p.map(u=>evaluateP2(c,u)),s=summarizeP2(c,r);
 assert.ok(s.p2.research.ranks.length);assert.ok(s.p2.research.profileComparisons.length);assert.ok(s.p2.research.ranks.every(v=>v.leader===null));
 assert.equal(summarizeP2(c,r.slice(1)).p2.research.ranks.length,0);
});

test("rank evidence refuses underresolved adjusted percentile and tied point maximum",()=>{const a=Array.from({length:99},()=>[.8,.4,.1]);assert.equal(rankEvidence([.8,.4,.1],a,.05,99).status,"insufficient_tail_resolution");assert.equal(rankEvidence([.8,.8,.1],Array.from({length:999},()=>[.8,.4,.1]),.05,999).leader,null);});

test("undefined point estimate cannot yield bootstrap interval or first-place share",()=>{const r=rankEvidence([null,.3],Array.from({length:99},()=>[.8,.3]),.05,99);assert.equal(r.comparisons[0].low,null);assert.deepEqual(r.topShares,[null,null]);});
