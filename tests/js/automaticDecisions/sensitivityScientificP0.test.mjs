import test from "node:test";
import assert from "node:assert/strict";
import {finiteMean,maxAbsFinite,metricComplete,rankDiagnostic,certificateScope,plannedBlockCoverage,validLimits} from "../../../gui/src/automaticDecisions/sensitivityScientific.js";
import {globalSensitivity,sensitivityComparison} from "../../../gui/src/automaticDecisions/sensitivityResults.js";
import {pointStatus,thresholdBrackets} from "../../../gui/src/automaticDecisions/sensitivityAnalytics.js";
import {rationalPoint} from "../../../gui/src/automaticDecisions/sensitivityP2.js";
const c={experiment:"sobol",sobolN:3,alpha:.05};
const tags=["A","B","prior","c","rhoScale","drop"];
const r=(i,tag,v)=>({unit:{i,tag},comparison:[{method:6,loss:v,tight:null}]});
const series=()=>Array.from({length:3},(_,i)=>tags.map((tag,j)=>r(i,tag,i+j/10))).flat();
test("A2 P0: unavailable values and slopes cannot become zero or infinity",()=>{
 assert.equal(finiteMean([null,1]),null);assert.equal(finiteMean([]),null);assert.equal(maxAbsFinite([null,NaN,Infinity]),null);assert.equal(maxAbsFinite([-2,1]),2);
 assert.equal(metricComplete({complete:true,plannedReps:2,fn:.1,fnN:1},"fn"),false);
 assert.equal(metricComplete({complete:true,plannedReps:2,fn:0,fnN:2},"fn"),true);
});
test("A2 P0: no complete-case Sobol estimator on undefined output",()=>{
 const a=series(),good=globalSensitivity(c,a).filter(x=>x.metric==="loss");assert.equal(good.length,4);assert.ok(good.every(x=>x.complete&&Number.isFinite(x.total)));
 a[0].comparison[0].loss=null;
 const bad=globalSensitivity(c,a).filter(x=>x.metric==="loss");assert.equal(bad.length,4);assert.ok(bad.every(x=>!x.complete&&x.total===null&&x.status==="undefined_metric_on_design"));
 const dup=series();dup[0]=dup[1];assert.ok(globalSensitivity(c,dup).every(x=>!x.complete));
});
test("A2 P0: Morris missing output cannot be treated as zero",()=>{
 const a=Array.from({length:3},(_,i)=>["start","prior","c","rhoScale","drop"].map((tag,step)=>({unit:{i,tag,step,delta:step?1:0},comparison:[{method:6,loss:i+step}]}))).flat();
 assert.ok(globalSensitivity({...c,experiment:"morris"},a).every(v=>v.complete&&v.muStar===1));
 a[2].comparison[0].loss=null;
 assert.ok(globalSensitivity({...c,experiment:"morris"},a).every(v=>v.muStar===null&&!v.complete));
});
test("A2 P0: rank is exploratory unless all factors pass and pointwise intervals separate",()=>{
 const rows=[{factor:"a",total:.7,totalLow:.6,totalHigh:.8,complete:true,diagnostic:"diagnostic_pass"},{factor:"b",total:.2,totalLow:.1,totalHigh:.3,complete:true,diagnostic:"diagnostic_pass"}];
 assert.equal(rankDiagnostic(rows,"total",["a","b"],true).leader,"a");
 assert.equal(rankDiagnostic(rows,"total",["a","b"],false).leader,null);
 assert.equal(rankDiagnostic([rows[0],{...rows[1],totalHigh:.65}],"total",["a","b"],true).status,"not_separated");
 assert.equal(rankDiagnostic([rows[0],{...rows[1],diagnostic:"no_interval"}],"total",["a","b"],true).leader,null);
 assert.equal(rankDiagnostic(rows.slice(0,1),"total",["a","b"],true).leader,null);
});
test("A2 P0: mixed certificates, absent repeats and duplicate blocks",()=>{
 assert.equal(certificateScope([{certificateScope:"conditional_pointwise"},{certificateScope:"not_applicable"}]),"mixed_scope");
 const limits={coverage:.7,loss:1,fn:.1,fp:.1},row={method:6,coverage:.8,loss:.5,fn:.05,fp:.02,tight:.75,upperRisk:.8,certificateScope:"conditional_pointwise"};
 const a={unit:{rep:0},comparison:[row]},b={unit:{rep:1},comparison:[{...row,certificateScope:"not_applicable"}]};
 assert.equal(pointStatus([a,a],6,limits,2),"incomplete");
 assert.equal(pointStatus([a,b],6,limits,2),"empirical_only");
 assert.equal(pointStatus([a,{...b,comparison:[{...row,fn:null}]}],6,limits,2),"not_evaluated");
 assert.equal(validLimits({...limits,fn:2}),false);
 const p=[{i:0},{i:1}];assert.equal(plannedBlockCoverage([{unit:p[0]},{unit:p[0]}],p,u=>u.i),false);
 const ar=[{...a,unit:{x:1,rep:0}},{...b,unit:{x:1,rep:1}}],s=sensitivityComparison({...c,experiment:"grid"},ar,ar.map(x=>x.unit));
 assert.equal(s.comparison[0].certificateScope,"mixed_scope");
});
test("A2 P0: threshold detection cannot bridge an undefined point",()=>{
 const a=[{x:0,fn:0,fnN:2,plannedReps:2,complete:true},{x:1,fn:.5,fnN:1,plannedReps:2,complete:true},{x:2,fn:1,fnN:2,plannedReps:2,complete:true}];
 assert.deepEqual(thresholdBrackets(a,"fn",.5),[]);
 assert.deepEqual(thresholdBrackets(a,"fn",0),[{from:0,to:0,kind:"sample_equals"}]);
});
test("A2 P0: rational candidate from partial method set is not full optimum; oracle excluded",()=>{
 const limits={coverage:.7,loss:1,fn:.1,fp:.1},row={coverage:.8,loss:.5,fn:.05,fp:.02};
 const a=rationalPoint([{...row,method:6},{...row,method:10,loss:0}],limits);assert.equal(a.status,"empirical_partial_candidates");assert.deepEqual(a.methods,[6]);
 const b=rationalPoint([{...row,method:6,fn:.5}],limits);assert.equal(b.status,"not_evaluated");
 const full=[3,4,6,7,8,9,11].map(method=>({...row,method,loss:method===6?.2:.5}));
 assert.equal(rationalPoint(full,limits).status,"empirical_mean_only");
 assert.equal(rationalPoint(full.map(v=>({...v,fn:.5})),limits).status,"no_empirical_candidate");
});
