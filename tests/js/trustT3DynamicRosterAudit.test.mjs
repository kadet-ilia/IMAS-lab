import test from "node:test";
import assert from "node:assert/strict";
import {auditDynamicRosterT3,boundedMeanUpperT3} from "../../gui/src/trustT3/dynamicRosterAudit.js";
import {runDynamicRosterStudy} from "../../research/E7/t3-dynamic-roster.mjs";
test("KL bounded-score upper endpoint and finite Bernoulli coverage",()=>{
 assert.ok(Math.abs(boundedMeanUpperT3(0,100,.05)-(1-Math.pow(.05,.01)))<1e-12);
 assert.equal(boundedMeanUpperT3(1,100,.05),1);
 for(const p of [.01,.1,.3,.5,.75,.9,.99]){
  let pmf=(1-p)**20,miss=0;for(let k=0;k<=20;k++){if(boundedMeanUpperT3(k/20,20,.05)<p)miss+=pmf;pmf*=((20-k)/(k+1))*p/(1-p);}assert.ok(miss<=.05+1e-12);
 }
});
test("complete dynamic archive is audited and underpowered results are not certified",()=>{
 const a=runDynamicRosterStudy({runs:1,losses:[.1],seed:20270108}),r=auditDynamicRosterT3(a);
 assert.equal(r.scenarios[0].selected,null);assert.equal(r.operationalAuthorization,false);assert.equal(r.scenarios[0].alternatives.length,4);
 for(const change of [x=>x.rows.pop(),x=>x.rows[0]=x.rows[1],x=>x.rows[3].trace[0].admitted=1,x=>x.rows[3].passport.rosterBank.members[0].risk=.05,x=>x.rows[0].trace[40].regime=(x.rows[0].trace[40].regime+1)%3,x=>x.rows[0].metrics.detection_rate=.5,x=>x.rows[0].metrics.false_honest_count=1]){const b=JSON.parse(JSON.stringify(a));change(b);assert.throws(()=>auditDynamicRosterT3(b));}
});
