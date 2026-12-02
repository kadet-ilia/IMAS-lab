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
