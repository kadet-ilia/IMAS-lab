import test from "node:test";
import assert from "node:assert/strict";
import {createT3Policy} from "../../gui/src/trustT3/policy.js";
const agents=["a","b","c","d","e"],contexts=["x"];
const make=(opts={})=>createT3Policy({agents,contexts,model:{horizon:200},verifyEvidence:(e,proof)=>proof==="ok"?{verified:true,group:e.observer}:null,verifyRecovery:(a,p)=>p==="admin",...opts});
const events=(tick,q=.92)=>agents.slice(1).map(observer=>({eventId:observer+":"+tick,tick,observer,target:"a",context:"x",q,weight:1,proof:"ok"}));
const target=r=>r.results.find(x=>x.target==="a");
test("no evidence means no admission",()=>{const p=make();assert.equal(target(p.advance()).eligible,false);});
test("reject unauthenticated and self evidence",()=>{const p=make(),e=events(1);e[0].proof="bad";e[1].observer="a";const r=p.advance(e);assert.equal(r.rejected.invalid,2);assert.equal(target(r).eligible,false);});
test("replay and ambiguous pair rejected",()=>{const p=make(),e=events(1);p.advance(e);const r=p.advance([{...e[0],tick:2},...events(2),{...events(2)[1],eventId:"extra"}]);assert.equal(r.rejected.replay,1);assert.equal(r.rejected.duplicatePair,2);});
test("group identities cannot multiply quorum",()=>{const p=make({verifyEvidence:()=>({verified:true,group:"same"})});const r=target(p.advance(events(1)));assert.equal(r.groups,1);assert.equal(r.eligible,false);});
test("group reassignment rejected",()=>{const p=make({verifyEvidence:(e,proof)=>({verified:true,group:proof})});p.advance(events(1));const e=events(2);e[0].proof="changed";assert.equal(p.advance(e).rejected.groupConflict,1);});
test("nominal strict admission then missing quorum revokes",()=>{const p=make();let r;for(let i=1;i<=150;i++)r=target(p.advance(events(i)));assert.equal(r.status,"ADMITTED");assert.ok(r.slowLower>=.6);assert.equal(target(p.advance()).status,"PROBATION");});
test("attack latches and authorization cannot immediately readmit",()=>{const p=make();let r;for(let i=1;i<=30;i++)r=target(p.advance(events(i,.1)));assert.equal(r.status,"QUARANTINED");r=target(p.advance(events(31),[{authorizationId:"r",tick:31,target:"a",context:"x",proof:"bad"}]));assert.equal(r.status,"QUARANTINED");r=target(p.advance(events(32),[{authorizationId:"r",tick:32,target:"a",context:"x",proof:"admin"}]));assert.equal(r.status,"RECOVERY");assert.equal(r.eligible,false);});
test("recovery requires new epoch even after good evidence",()=>{const p=make();for(let i=1;i<=30;i++)p.advance(events(i,.1));p.advance(events(31),[{authorizationId:"r",tick:31,target:"a",context:"x",proof:"admin"}]);let r;for(let i=32;i<=200;i++)r=target(p.advance(events(i)));assert.equal(r.status,"RECOVERY");assert.equal(r.eligible,false);assert.equal(r.reason,"new_epoch_required");assert.throws(()=>p.advance());});
test("verifier exception leaves tick unchanged",()=>{const p=make({verifyEvidence:()=>{throw Error("failure")}});assert.throws(()=>p.advance(events(1)));assert.equal(p.tick,0);});
test("invalid configuration rejected",()=>{assert.throws(()=>make({policy:{retainLower:.9}}));assert.throws(()=>make({agents:["a","a"]}));});

test("immediate poor verified group statistic suspends admission",()=>{const p=make();let r;for(let i=1;i<=150;i++)r=target(p.advance(events(i)));assert.equal(r.eligible,true);r=target(p.advance(events(151,.1)));assert.equal(r.eligible,false);assert.equal(r.status,"PROBATION");});
test("recovery authorization with ongoing poor evidence cannot release quarantine",()=>{const p=make();for(let i=1;i<=30;i++)p.advance(events(i,.1));const r=target(p.advance(events(31,.1),[{authorizationId:"r",tick:31,target:"a",context:"x",proof:"admin"}]));assert.equal(r.status,"QUARANTINED");});

test("same-batch duplicate event IDs rejected independent of order",()=>{const e=events(1);e[1].eventId=e[0].eventId;const a=make().advance(e),b=make().advance([...e].reverse());assert.equal(a.rejected.replay,2);assert.equal(b.rejected.replay,2);assert.equal(target(a).groups,2);assert.equal(target(b).groups,2);});
test("conflicting initial provenance bindings rejected",()=>{const p=make({verifyEvidence:(e,proof)=>({verified:true,group:proof})});const e=events(1);e.push({...e[0],target:"c",eventId:"conflict",proof:"other"});const r=p.advance(e);assert.equal(r.rejected.groupConflict,2);});
