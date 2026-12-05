import test from "node:test";
import assert from "node:assert/strict";
import {scientificConclusion,chartProfile,radiusView,displayStatus,p2Coordinates,p2CaseId,p2Profile,p2Degradation,matchedEffects,monitorView} from "../../../gui/src/automaticDecisions/robustnessPresentation.js";
test("ROB-P1 conclusion never treats unknown, missing, oracle or partial data as approval",()=>{
 for(const point of [undefined,{method:10,status:"admissible",complete:true},{method:6,status:"unknown",complete:false},{method:6,status:"violated",complete:false}]){
 const r=scientificConclusion({point});assert.equal(r.operationalApproval,false);assert.notEqual(r.status,"admissible");}
 assert.equal(scientificConclusion({point:{method:6,status:"admissible",simultaneousStatus:"unknown",complete:true},statistical:true}).status,"unknown");
 assert.equal(displayStatus({id:"M10",status:"admissible"}),"oracle_excluded");
});
test("ROB-P1 profiles preserve missing values, partial CIs are not plotted, TV lower-only is not an interval",()=>{
 const a=chartProfile([{x:0,loss:1,lossLow:.8,lossHigh:1.2,complete:true},{x:.5,loss:.4,lossLow:.3,lossHigh:.5,complete:false},{x:1}],"loss");
 assert.deepEqual(a.map(v=>v.ciBand),[[.8,1.2],null,null]);assert.equal(a[2].value,null);
 const r=radiusView([{method:10,lower:.1,upper:.2},{method:6,certifiedTVLower:.1},{method:3,lower:.2,upper:.3},{method:4,lower:null,upper:null}]);
 assert.equal(r.length,3);assert.equal(r[0].upper,null);assert.ok(Math.abs(r[1].gap-.1)<1e-10);assert.equal(r[2].lower,null);
});
test("ROB-P1 case/slice roundtrip and profiles keep missing cells",()=>{
 for(const L of [2,3,5])for(const d of [2,3])for(let i=0;i<L**d;i++)assert.equal(p2CaseId(p2Coordinates(i,L,d),L),i);
 const points=[{case:0,values:[0,0,0],complete:true,reps:2,loss:.2,bounds:[{metric:"loss",low:.1,high:.4,n:2}]}];
 const p=p2Profile(points,2,[0,0,0],2);assert.equal(p[0].lossLow,.1);assert.equal(p[1].case,4);assert.equal(p[1].status,"missing");assert.equal(p2CaseId([.25,0],2),null);
});
test("ROB-P1 degradation requires complete baseline and complete paired means",()=>{
 const b={case:0,complete:true,loss:.5,coverage:.7},v={case:1,complete:true,loss:.9,coverage:.7};
 assert.equal(p2Degradation([{...b,complete:false},v]).length,0);
 assert.equal(p2Degradation([b,v,{case:2,complete:false,loss:.2,coverage:.1}]).length,2);
 assert.ok(Math.abs(p2Degradation([b,v])[1].deltaLoss-.4)<1e-12);
});
test("ROB-P1 matched effects require same target and all unique repeat pairs; exclude oracle",()=>{
 const rows=[0,1].flatMap(rep=>[{method:6,rep,loss:.3,coverage:.5,target:.5},{method:3,rep,loss:.4,coverage:.5,target:.5},{method:10,rep,loss:0,coverage:.5,target:.5}]);
 let r=matchedEffects(rows,2);assert.equal(r.length,2);assert.ok(Math.abs(r.find(v=>v.method===3).deltaLoss-.1)<1e-12);
 r=matchedEffects(rows.map(v=>v.method===3&&v.rep===1?{...v,target:.6}:v),2);assert.equal(r.find(v=>v.method===3).deltaLoss,null);
 assert.equal(matchedEffects([...rows,rows[1]],2).find(v=>v.method===3).complete,false);
});
test("ROB-P1 monitor separates current from next admission",()=>{
 assert.deepEqual(monitorView({trace:[{epoch:0,active:false,nextActive:true,gate:{certified:true,observedViolation:false},event:"admit",deployedTruth:{loss:1,coverage:0}}]}).map(v=>[v.active,v.nextActive,v.certified,v.alarm]),[[0,1,1,false]]);
});
