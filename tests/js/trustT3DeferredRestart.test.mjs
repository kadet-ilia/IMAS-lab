import test from "node:test";
import assert from "node:assert/strict";
import {sequentialConfig,createSequential,stepSequential} from "../../gui/src/trustT3/sequential.js";
const c=sequentialConfig({horizon:160,revocationPatience:3,restartAfterGood:true});
const advance=(s,q,n=1,config=c)=>{for(let i=0;i<n;i++)s=stepSequential(s,q,config);return s;};
test("wait for recovery without admitting or consuming more episodes",()=>{let s=advance(createSequential(c),.92,40);assert.ok(s.certificate);s=advance(s,.25,30);assert.equal(s.episode,1);assert.equal(s.waitingRestart,true);assert.equal(s.certificate,null);s=advance(s,.92);assert.equal(s.episode,2);assert.equal(s.n,0);assert.equal(s.sum,0);assert.equal(s.certificate,null);s=advance(s,.92);assert.equal(s.n,1);assert.equal(s.sum,.92);s=advance(s,.92,40);assert.ok(s.certificate);});
test("no good trigger and no remaining budget fail closed",()=>{let s=advance(createSequential(c),.98,40);s=advance(s,.1,3);s=advance(s,null,10);assert.equal(s.pendingRestart,true);assert.equal(s.episode,1);s=advance(s,.98);s=advance(s,.98,30);assert.ok(s.certificate);s=advance(s,.1,3);s=advance(s,.98);assert.equal(s.exhausted,true);assert.equal(s.certificate,null);});
test("restart mode cannot change mid-run",()=>{assert.throws(()=>stepSequential(createSequential(c),.9,{...c,restartAfterGood:false}));});
