import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {BASE,validateExt,lawsExt} from "../../../gui/src/automaticDecisions/extendedModel.js";
import {runStability} from "../../../gui/src/automaticDecisions/lyapunov.js";
import {runP2,delayCertificate,posteriorEnvelope} from "../../../gui/src/automaticDecisions/stabilityP2.js";
const c=validateExt({...BASE,groups:[1],u:[[.1],[.9]],rho:[0],drop:0,prior:.4});
const target=lawsExt(c).nominal.flat(),initial=[[.5,.5],[.5,.5]],base={...runStability({target,initial,steps:8}),config:{radius:0}};
const run=(raw={})=>runP2(base,c,{steps:8,reps:8,noiseBatch:10,certificatePoints:3,...raw});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),a+" != "+b);
test("P2 ISS bounded input and k=0 negative control",()=>{const r=run();for(const x of r.iss.rows)assert.ok(x.norm<=x.bound+1e-9);near(r.iss.asymptoticBound,r.iss.W);assert.equal(run({gain:0}).iss.iss,false);});
test("P2 stochastic exact moments and paired equal-gain control",()=>{const r=run({gain:.5,compareGain:.5});near(r.stochastic.variance,.036);near(r.stochastic.stationaryMean,.012);for(const x of r.stochastic.rows){near(x.difference,0);near(x.pairedSE,0);near(x.theory,x.compareTheory);assert.ok(x.low<=0&&x.high>=0);}assert.deepEqual(r.stochastic.first.states,r.stochastic.first.compareStates);});
test("P2 delay exact thresholds and counterexample",()=>{near(delayCertificate(.5,0).critical,2);near(delayCertificate(.5,1).critical,1);near(delayCertificate(.5,2).critical,2*Math.sin(Math.PI/10));assert.equal(delayCertificate(.9,2).status,"unstable");assert.equal(delayCertificate(1,1).status,"near_boundary_unclassified");assert.equal(delayCertificate(0,2).status,"stable_not_asymptotic");const r=run({linearGain:.9,delay:2});near(r.delay.rows[1].e,.1);near(r.delay.rows[2].e,-.8);});
test("P2 switching periodic vs arbitrary, including unstable mode",()=>{const r=run({switchGain:2.2,switchGain2:.5});near(r.switching.periodMultiplier,.6);assert.equal(r.switching.periodicStatus,"asymptotic");assert.equal(r.switching.commonContraction,false);near(r.switching.rows[2].e,-.6);assert.equal(run({switchGain:2.2,switchGain2:2.2}).switching.periodicStatus,"unstable");});
test("P2 sufficient certificate is conservative and monotone",()=>{const r=run();assert.equal(r.certificate.status,"exact");for(const x of r.certificate.rows){assert.ok(x.certifiedMass<=x.actualCoverage+1e-9);near(x.certifiedDisagreement,0);}const curve=r.certificate.curve;for(let i=1;i<curve.length;i++)assert.ok(curve[i].certifiedMass<=curve[i-1].certifiedMass+1e-9);near(curve[0].certifiedMass,1);const [lo,hi]=posteriorEnvelope(.54,.04,0,0,1,2,.4);near(lo,.04/.58);near(hi,.04/.58);});
test("P2 no fake field certificate, budget/linear controls",()=>{assert.equal(run().acceptance.operationalStability,false);assert.throws(()=>run({reps:1}));assert.throws(()=>run({gain:1.5}));assert.equal(runP2({...base,mode:"linear"},c,{steps:2,reps:2}).certificate.status,"not_applicable_linear");});
test("P2 independent Python replay and certificate arithmetic",{skip:!process.env.E2_PYTHON},()=>{const file=fileURLToPath(new URL("../../../research/automatic-decisions/reference/stability_p2_reference.py",import.meta.url));const r=spawnSync(process.env.E2_PYTHON,[file],{input:JSON.stringify(run()),encoding:"utf8"});assert.equal(r.status,0,r.error?.message||r.stderr||r.stdout);});

test("P2 validates state dimensions and numerical boundary",()=>{
 assert.throws(()=>runP2({...base,initial:[[1,0]]},c,{steps:2,reps:2}));
 assert.throws(()=>runP2(base,{...c,groups:[2]},{steps:2,reps:2}));
 const r=run({linearGain:1-1e-12,delay:1});
 assert.equal(r.delay.certificate.status,"near_boundary_unclassified");
});
test("P2 deterministic certificate with a nonzero radius and multiple groups",()=>{
 const m=validateExt({...BASE,groups:[2,2],u:[[.1,.2],[.9,.8]],rho:[.2,.3],drop:.2});
 const q=lawsExt(m).nominal.flat(),i=q.map(b=>b.map((v,j)=>.99*v+.01*Number(j===0)));
 const b={...runStability({target:q,initial:i,steps:4}),config:{radius:.03}};
 const r=runP2(b,m,{steps:4,reps:3,noiseBatch:100,certificatePoints:3});
 assert.equal(r.certificate.status,"exact");assert.ok(r.certificate.curve[0].certifiedMass>0);
 for(const row of r.certificate.rows){assert.ok(row.certifiedMass<=row.actualCoverage+1e-9);near(row.certifiedDisagreement,0);}
});

test("P2 refined envelope dominates global TV and is informative at equilibrium for default E2",()=>{
 const m=validateExt(BASE),q=lawsExt(m).nominal.flat(),b={...runStability({target:q,initial:q,steps:2}),config:{radius:.1}};
 const r=runP2(b,m,{steps:2,reps:2,noiseBatch:20,certificatePoints:2});
 assert.equal(r.certificate.status,"exact");assert.ok(r.certificate.curve[0].certifiedMass>0);
 for(const x of [...r.certificate.rows,...r.certificate.curve])assert.ok(x.certifiedMass>=x.globalCertifiedMass-1e-9);
});
