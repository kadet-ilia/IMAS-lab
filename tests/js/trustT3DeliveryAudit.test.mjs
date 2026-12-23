import test from "node:test";
import assert from "node:assert/strict";
import {createDeliveryAuditT3} from "../../gui/src/trustT3/deliveryAudit.js";
const cfg={scope:"audit",plan:Array.from({length:100},()=>["a","b"]),risk:.01,verifyAudit:(x,p)=>p===x.id+":"+x.tick};
const rec=(t,qa,qb,da,db)=>[{id:"a",tick:t,quality:qa,delivered:da,proof:"a:"+t},{id:"b",tick:t,quality:qb,delivered:db,proof:"b:"+t}];
test("persistent selective delivery is detected but not authorization",()=>{const p=createDeliveryAuditT3(cfg);let r;for(let t=1;t<=100;t++)r=p.advance(rec(t,1,0,true,false));assert.equal(r.alarm,true);assert.equal(r.positive,100);assert.equal(r.informative,100);assert.ok(!Object.hasOwn(r,"eligible"));});
test("ties, common loss and balanced orientation do not create persistent signal",()=>{const p=createDeliveryAuditT3(cfg);let r;for(let t=1;t<=100;t++)r=p.advance(t%2?rec(t,1,0,true,true):rec(t,0,0,false,true));assert.equal(r.alarm,false);assert.equal(r.positive,0);});
test("missing and duplicate audits cannot raise e-wealth relative to complete valid stream",()=>{const a=createDeliveryAuditT3(cfg),b=createDeliveryAuditT3(cfg);for(let t=1;t<=100;t++){const rows=rec(t,1,0,true,false),x=a.advance(rows),y=b.advance(t%2?[rows[0],rows[0]]:[]);assert.ok(y.logE<=x.logE+1e-12);assert.equal(y.alarm,false);assert.equal(y.complete,0);}});
test("plan is immutable; unauthenticated, stale and unscheduled audits fail closed",()=>{const plan=[["a","b"],null],p=createDeliveryAuditT3({...cfg,plan});plan[0][0]="c";assert.equal(p.plan[0][0],"a");assert.equal(p.advance(rec(2,1,0,true,false)).complete,0);assert.throws(()=>p.advance(rec(2,1,0,true,false)));assert.equal(p.tick,1);assert.equal(p.advance().tick,2);});
