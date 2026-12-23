import test from "node:test";
import assert from "node:assert/strict";
import {createJournaledT3} from "../../gui/src/trustT3/journal.js";
const options={n:5,horizon:100,badBound:1};
const frame=q=>({values:Array(5).fill(.6),available:Array(5).fill(true),evidence:Array.from({length:5},()=>Array(5).fill(q))});
// Test doubles only; deployment needs an authenticated store and monotonic anchor.
function fixture(){
 let state={revision:0,record:null},fail=false;
 const store={read:()=>state,commit:(id,rev,next)=>{if(fail||state.revision!==rev)return false;state=next;return true;}};
 const seal=x=>"test:"+x,verify=(x,tag)=>tag===seal(x);
 const make=(o=options)=>createJournaledT3({runId:"r",options:o,store,seal,verify});
 return {make,store,get state(){return state;},set state(v){state=v;},set fail(v){fail=v;}};
}
test("journal restore replays committed frames",()=>{const f=fixture(),a=f.make();for(let i=0;i<40;i++)a.advance(frame(.92));const b=f.make();assert.equal(b.revision,40);const r=b.advance(frame(.92));assert.equal(r.full.available,true);assert.equal(r.tick,41);});
test("failed CAS never returns a decision and poisons instance",()=>{const f=fixture(),a=f.make();f.fail=true;assert.throws(()=>a.advance(frame(.92)));assert.equal(a.revision,0);assert.equal(a.failed,true);assert.throws(()=>a.advance(frame(.92)));f.fail=false;assert.equal(f.make().advance(frame(.92)).tick,1);});
test("stale writer cannot overwrite committed revision",()=>{const f=fixture(),a=f.make(),b=f.make();a.advance(frame(.92));assert.throws(()=>b.advance(frame(.92)));assert.equal(f.state.revision,1);});
test("tampering and rollback relative to anchor rejected",()=>{const f=fixture(),a=f.make();a.advance(frame(.92));const old=f.state;a.advance(frame(.92));const latest=f.state;f.state={revision:2,record:old.record};assert.throws(()=>f.make());f.state={revision:2,record:{...latest.record,payload:latest.record.payload+" "}};assert.throws(()=>f.make());});
test("configuration changes rejected on restore",()=>{const f=fixture();f.make().advance(frame(.92));assert.throws(()=>f.make({...options,badBound:0}));});
test("missing evidence survives JSON replay",()=>{const f=fixture(),a=f.make(),x=frame(.92);x.evidence[0][1]=NaN;a.advance(x);const b=f.make();assert.equal(b.advance(frame(.92)).tick,2);});
