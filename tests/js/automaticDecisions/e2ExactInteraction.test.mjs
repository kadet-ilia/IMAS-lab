import {nestedCalibration,pairedInteraction} from "../../../gui/src/automaticDecisions/interactionPaired.js";
import test from "node:test";
import assert from "node:assert/strict";
import {BASE} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {rat,decimal,exactBernsteinRegions,exactInteractionStudy} from "../../../gui/src/automaticDecisions/interactionExact.js";
import {EXTRA_DEFAULTS,studyPlan,evaluateUnit,summarizeStudy} from "../../../gui/src/automaticDecisions/extendedStudies.js";
const c={...BASE,groups:[2,2,2],rhoFrom:.1,rhoTo:.8,dropFrom:.1,dropTo:.7,m:1000,reps:1};
test("Exact decimal, strict signs and zero boundaries",()=>{
 assert.deepEqual(decimal(.125),rat(1n,8n));assert.deepEqual(decimal(1e-8),rat(1n,100000000n));
 const r=exactBernsteinRegions([rat(-1n),rat(1n)],rat(0n),rat(1n),5);
 assert.equal(r.length,2);assert.deepEqual(r.map(v=>v.sign),["nonpositive","nonnegative"]);
 assert.equal(exactBernsteinRegions([rat(0n)],rat(0n),rat(1n))[0].sign,"zero");
});
test("Exact rational decomposition and continuous fixed-pair derivative regions",()=>{
 const r=exactInteractionStudy(c);assert.equal(r.summary.length,4);assert.equal(r.trace.length,32);assert.equal(r.coefficients.length,20);
 for(const v of r.exact){const f=z=>[BigInt(z.numerator),BigInt(z.denominator)],a=f(v.total),b=f(v.structuralExact),d=f(v.switchExact);assert.deepEqual(a,rat(b[0]*d[1]+d[0]*b[1],b[1]*d[1]));const h=f(v.switchBoundExact);assert.ok((d[0]<0n?-d[0]:d[0])*h[1]<=h[0]*d[1]);if(v.signStable)assert.equal(v.sign,v.structuralSign);}
 for(const v of r.coefficients){const rr=r.regions.filter(z=>z.policy===v.policy&&z.metric===v.metric&&z.component===v.component);assert.equal(rr[0].from.value,c.dropFrom);assert.equal(rr.at(-1).to.value,c.dropTo);assert.ok(rr.every((z,i)=>!i||z.from.numerator===rr[i-1].to.numerator&&z.from.denominator===rr[i-1].to.denominator));}
});
test("Dispatcher",()=>{const raw={...EXTRA_DEFAULTS,...c,experiment:"exactInteraction"},p=studyPlan("sensitivity",raw);assert.equal(p.length,1);const r=evaluateUnit("sensitivity",raw,p[0],1),o=summarizeStudy("sensitivity",raw,[r]);assert.equal(o.rows.length,4);assert.equal(o.aux.length,32);});

test("Nested calibration frequencies and sharper exact switch bounds",()=>{
 const sizes=[100,500,2000],counts=nestedCalibration(c,sizes,0);
 for(let i=0;i<sizes.length;i++)for(let l=0;l<2;l++)for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++){
  const a=counts[i][l][x][g];assert.equal(a.reduce((s,v)=>s+v,0),sizes[i]);
  if(i)assert.ok(a.every((v,j)=>v>=counts[i-1][l][x][g][j]));
 }
 assert.deepEqual(counts,nestedCalibration(c,sizes,0));assert.notDeepEqual(counts,nestedCalibration(c,sizes,1));
 const all=pairedInteraction(c,sizes,0);
 for(let i=0;i<all.length;i++){assert.deepEqual(all[i].counts,counts[i]);assert.equal(all[i].calibrationDesign,"provided_nested");
  for(const z of all[i].exact){const f=v=>[BigInt(v.numerator),BigInt(v.denominator)],le=(a,b)=>a[0]*b[1]<=b[0]*a[1],p=f(z.switchExact),a=[p[0]<0n?-p[0]:p[0],p[1]];assert.ok(le(a,f(z.conditionalBoundExact)));assert.ok(le(f(z.conditionalBoundExact),f(z.localBoundExact)));assert.ok(le(f(z.localBoundExact),f(z.switchBoundExact)));if(z.signStableConditional)assert.equal(z.sign,z.structuralSign);}
 }
 assert.throws(()=>exactInteractionStudy(c,0,[]));
});

test("Paired dispatcher exports all five levels",()=>{const raw={...EXTRA_DEFAULTS,...c,experiment:"pairedInteraction"},p=studyPlan("sensitivity",raw);assert.equal(p.length,1);const r=evaluateUnit("sensitivity",raw,p[0],1),o=summarizeStudy("sensitivity",raw,[r]);assert.equal(o.rows.length,20);assert.equal(o.aux.length,160);assert.deepEqual(r.results.map(v=>v.appliedModel.m),[500,2000,5000,20000,100000]);});
