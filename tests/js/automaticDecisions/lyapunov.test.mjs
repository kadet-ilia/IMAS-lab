import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import {linearCertificate,runStability} from "../../../gui/src/automaticDecisions/lyapunov.js";
import {BASE,validateExt,lawsExt} from "../../../gui/src/automaticDecisions/extendedModel.js";
const target=[[.2,.3,.5],[.6,.4]],initial=[[.6,.1,.3],[.2,.8]];
const run=(extra={})=>runStability({target,initial,steps:20,...extra});
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),a+" != "+b);
test("exact spectrum and classification including boundary",()=>{
 for(const [k,rho,kind] of [[0,1,"stable_not_asymptotic"],[.5,.5,"asymptotic"],[1,0,"asymptotic"],[1.5,.5,"asymptotic"],[2,1,"stable_not_asymptotic"],[2.2,1.2,"unstable"]]){
  const c=linearCertificate(k);near(c.rho,rho);assert.equal(c.classification,kind);
  const r=run({gain:k,mode:"linear"});for(const row of r.rows){near(row.V,r.rows[0].V*rho**(2*row.t));if(row.deltaV!==null)near(row.deltaV,-c.mu*row.V);}
 }
});
test("probability invariant and no silent projection",()=>{
 for(const gain of [0,.001,.35,1])assert.ok(run({gain}).summary.simplexValidAll);
 assert.throws(()=>run({gain:1.5}));assert.throws(()=>run({initial:[[1.1,-.1,0],[.2,.8]]}));assert.throws(()=>run({gain:NaN}));assert.throws(()=>run({steps:0}));
 assert.equal(run({gain:2.2,mode:"linear"}).summary.simplexValidAll,false);
});
test("actual E2 laws, product simplex dimension and known exact solution",()=>{
 const target=lawsExt(validateExt(BASE)).nominal.flat(),initial=target.map(a=>a.map((v,j)=>.5*v+.5*Number(j===0)));
 const r=runStability({target,initial,gain:.5,steps:8});
 assert.equal(r.dimension,2*BASE.groups.reduce((a,b)=>a+b,0));
 for(const row of r.rows)near(row.V,r.rows[0].V*4**(-row.t));
});
test("pulse identity and analytic settling after pulse",()=>{
 const r=run({gain:.5,pulse:{at:3,law:initial},tolerance:.01});
 assert.equal(r.rows[3].forced,true);assert.equal(r.summary.settlingOrigin,4);
 assert.ok(r.summary.maxIdentityResidual<1e-12);assert.ok(r.rows[3].deltaV>0);
 assert.equal(run({gain:0}).summary.settlingSteps,null);
 assert.equal(run({gain:1}).summary.settlingSteps,1);
 assert.equal(run({initial:target,gain:2.2,mode:"linear"}).summary.settlingSteps,0);
 assert.equal(run({gain:.01,steps:1}).summary.observedWithinHorizon,false);
});
test("closed-form independent reference cases",()=>{
 const r=runStability({target:[[.25,.75]],initial:[[.75,.25]],gain:.5,steps:3,tolerance:.1});
 assert.deepEqual(r.rows.map(x=>x.V),[.5,.125,.03125,.0078125]);assert.equal(r.summary.settlingSteps,3);
});

test("independent Python closed-form parity (CI)",{skip:!process.env.E2_PYTHON},()=>{
 const script=fileURLToPath(new URL("../../../research/automatic-decisions/reference/lyapunov_reference.py",import.meta.url));
 for(const gain of [0,.001,.35,1,1.5,2,2.2]){
  const data=run({gain,mode:"linear",pulse:{at:3,law:initial}});
  const r=spawnSync(process.env.E2_PYTHON,[script,"-"],{input:JSON.stringify(data),encoding:"utf8"});
  assert.equal(r.status,0,r.error?.message||r.stderr||r.stdout);
 }
});
