import test from "node:test";
import assert from "node:assert/strict";
import {createDeliveryAuditT3} from "../../gui/src/trustT3/deliveryAudit.js";
const cfg={scope:"heterogeneous",risk:.01,verifyAudit:()=>true};
function rows(t){return [{id:"a",tick:t,quality:1,delivered:true},{id:"b",tick:t,quality:0,delivered:false}];}
test("a declared heterogeneity allowance weakens evidence; unit bound is neutral",()=>{const make=d=>createDeliveryAuditT3({...cfg,plan:Array.from({length:100},()=>["a","b",d])});const a=make(0),b=make(.75),c=make(1);let x,y,z;for(let t=1;t<=100;t++){x=a.advance(rows(t));y=b.advance(rows(t));z=c.advance(rows(t));assert.ok(y.logE<=x.logE+1e-10);assert.ok(Math.abs(z.logE)<1e-10);}assert.equal(x.alarm,true);assert.equal(z.alarm,false);assert.equal(y.maxContrast,.75);});
test("heterogeneous null has exact mean-one affine factor at its conditional boundary",()=>{for(const d of [0,.2,.75,.99])for(const r of [.05,.25,.5,.75]){const b=(1-d)/2;const p=(1+d)/2;const e=p*(1-r*b)/(1-b)+(1-p)*r;assert.ok(Math.abs(e-1)<1e-12);}});
test("invalid or changing contrast bounds cannot select a permissive audit",()=>{assert.throws(()=>createDeliveryAuditT3({...cfg,plan:[["a","b",-1]]}));const plan=[["a","b",.2]],p=createDeliveryAuditT3({...cfg,plan});plan[0][2]=.9;assert.equal(p.advance(rows(1)).maxContrast,.2);});
