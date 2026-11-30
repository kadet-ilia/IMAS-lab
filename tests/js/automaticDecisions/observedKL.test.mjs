import test from "node:test";
import assert from "node:assert/strict";
import {observedTables} from "../../../gui/src/automaticDecisions/observedCalibration.js";
import {bernoulliBounds} from "../../../gui/src/automaticDecisions/advancedMC.js";
import {createRecovery} from "../../../gui/src/automaticDecisions/recoveryCalibration.js";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
test("KL bounds improve rare-category upper bound, with equal error budget",()=>{
 const a=observedTables([[[1000,0]],[[0,1000]]],.05),b=observedTables([[[1000,0]],[[0,1000]]],.05,"kl");
 assert.ok(b.high[0][0][1]<a.high[0][0][1]/3);
 assert.ok(b.low[0][0][0]>a.low[0][0][0]);
 assert.equal(b.method,"kl");assert.equal(b.radii,null);
});
test("Chernoff intervals satisfy finite binomial coverage on enumerated grid",()=>{
 for(const n of [10,30,100])for(let j=1;j<100;j++){
  const p=j/100,alpha=.05;let mass=(1-p)**n,out=0;
  for(let k=0;k<=n;k++){const [l,h]=bernoulliBounds(k,n,alpha);if(p<l||p>h)out+=mass;mass*=((n-k)/(k+1))*p/(1-p);}
  assert.ok(out<=alpha+1e-10);
 }
});
test("KL recovery uses disjoint fixed train and validation and preserves safety gate",()=>{
 const R=createRecovery({...EXTRA_DEFAULTS,groups:[1,1],monitorRecovery:"observedKL",prior:.5,c:1.5,b:3,f:2,d:.2,recoveryTrain:1000,recoveryValidation:1000});
 for(let t=0;t<=2020;t++){const x=t%2,v={time:t,x,ix:[1+x,1+x],full:[x,x]};R.push(v,t+5,10);if(t<2010)assert.equal(R.action(v.ix),2);}
 const e=R.evidence();assert.equal(e.model.T.method,"kl");assert.equal(e.trainLast,1010);assert.equal(e.validationFirst,1011);assert.equal(e.phase,"admitted");assert.equal(R.action([1,1]),0);assert.equal(R.action([2,2]),1);
});
