import test from "node:test";
import assert from "node:assert/strict";
import {decisionMatrix} from "../../../gui/src/automaticDecisions/presentationCatalog.js";
import {deriveArticleMetrics,binaryConditionalMetrics} from "../../../gui/src/automaticDecisions/metricCatalog.js";
import {decisionBreakdown,lossBreakdown,paretoRows,distribution} from "../../../gui/src/automaticDecisions/generalAnalytics.js";
import {E2_AREAS,resolveNavigation} from "../../../gui/src/automaticDecisions/researchNavigation.js";
const eq=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
test("R5 exact independent integer enumeration of six state/action masses",()=>{
 let checked=0;
 // Exhaust all six-cell probability ledgers with denominator 8, including zero classes.
 for(let a=0;a<=8;a++)for(let b=0;b<=8-a;b++)for(let c=0;c<=8-a-b;c++)for(let d=0;d<=8-a-b-c;d++)for(let e=0;e<=8-a-b-c-d;e++){
  const f=8-a-b-c-d-e,raw={threat_prior:(d+e+f)/8,true_negative:a/8,false:b/8,miss:d/8,true_positive:e/8,coverage:(a+b+d+e)/8};
  const row=deriveArticleMetrics(raw),m=decisionMatrix(row);
  assert.deepEqual(m,[[a/8,b/8,c/8],[d/8,e/8,f/8]]);
  eq(row.correct_auto,(a+e)/8);eq(row.escalation,(c+f)/8);
  assert.equal(row.miss_given_threat,d+e+f?d/(d+e+f):null);
  assert.equal(row.false_given_no_threat,a+b+c?b/(a+b+c):null);
  assert.equal(row.error_given_auto,a+b+d+e?(b+d)/(a+b+d+e):null);
  const cost={b:7,f:3,d:1,c:2},expected=(7*d+3*b+e+2*(c+f))/8;
  const parts=lossBreakdown({...row,loss:expected},cost);
  assert.ok(parts);eq(parts.reduce((s,p)=>s+p.value,0),expected);
  checked++;
 }
 assert.equal(checked,1287);
});
test("R5 missing and invalid observations are never zero data",()=>{
 const raw={threat_prior:.3,true_negative:.5,false:.1,miss:.05,true_positive:.2,coverage:.85};
 const row=deriveArticleMetrics(raw);
 for(const key of Object.keys(raw))assert.equal(decisionMatrix({...raw,[key]:null}),null,key);
 assert.throws(()=>decisionMatrix(raw,NaN));
 assert.throws(()=>decisionMatrix(raw,-1));
 assert.equal(decisionBreakdown({...row,coverage:null}),null);
 assert.equal(lossBreakdown({...row,loss:null},{b:7,f:3,d:1,c:2}),null);
 assert.equal(lossBreakdown({...row,loss:0},{b:7,f:3,d:1,c:2}),null);
 assert.deepEqual(binaryConditionalMetrics({miss:0,false:0,coverage:0},0),{fn:null,fp:0,autoError:null});
 const rounding=decisionMatrix({threat_prior:.1,true_negative:.9,false:0,miss:.05,true_positive:.05+1e-12,coverage:1});
 assert.ok(rounding.flat().every(v=>v>=0&&v<=1));eq(rounding.flat().reduce((s,v)=>s+v,0),1);
});
test("R5 finite Pareto compares paired methods, excludes oracle and does not infer a frontier from unmatched data",()=>{
 const summary=[{method:3,coverage:.5,loss:2},{method:4,coverage:.7,loss:2},{method:6,coverage:.8,loss:3},{method:10,coverage:1,loss:0}];
 const raw=summary.flatMap(r=>[0,1].map(rep=>({...r,rep})));
 const p=paretoRows(raw,summary,.6);
 assert.equal(p.comparable,true);assert.deepEqual(p.points.filter(v=>v.frontier).map(v=>v.method),[4,6]);
 assert.equal(paretoRows(raw.filter(v=>!(v.method===4&&v.rep===1)),summary,.6).comparable,false);
 assert.equal(paretoRows([...raw,raw[0]],summary,.6).comparable,false);
});
test("R5 one observation has no statistical interval; absent input is not zero",()=>{
 assert.equal(distribution([null,NaN]),null);
 const d=distribution([.25]);assert.equal(d.n,1);assert.equal(d.mean,.25);assert.equal(d.lower,null);assert.equal(d.upper,null);
});
test("R5 route ownership and exact preset coverage",()=>{
 const all=E2_AREAS.flatMap(a=>a.routes);
 assert.equal(all.length,26);assert.equal(new Set(all.map(r=>r.id)).size,26);
 for(const a of E2_AREAS)for(const r of a.routes)assert.equal(resolveNavigation(a.id,r.id).active,r);
});
