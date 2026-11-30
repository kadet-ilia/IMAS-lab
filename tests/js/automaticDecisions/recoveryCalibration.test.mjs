import test from "node:test";
import assert from "node:assert/strict";
import {pairedRisk} from "../../../gui/src/automaticDecisions/pairedRisk.js";
import {createRecovery} from "../../../gui/src/automaticDecisions/recoveryCalibration.js";
import {EXTRA_DEFAULTS} from "../../../gui/src/automaticDecisions/extendedStudies.js";
import {monitorStudy} from "../../../gui/src/automaticDecisions/adequacyMonitor.js";
test("Empirical Bernstein handles identical paired differences and costs",()=>{
 const a=pairedRisk(Array(1000).fill(.5),2,.05,10);assert.ok(a.accepted&&a.variance===0&&a.lower<.5);
 assert.equal(pairedRisk(Array(1000).fill(0),2,.05,10).accepted,false);
 assert.equal(pairedRisk(Array(1000).fill(.5),2,.05,10,500,1000).accepted,false);
});
const c={...EXTRA_DEFAULTS,groups:[1,1],u:[[.1,.1],[.9,.9]],rho:[0,0],prior:.5,c:1.5,b:3,f:2,d:.2,monitorRecovery:"observed",recoveryTrain:1000,recoveryValidation:1000};
test("Strict post-alarm, joint observed counts, disjoint fit and validation",()=>{
 const R=createRecovery(c);
 for(let t=0;t<=2020;t++){const x=t%2,v={time:t,x,ix:[1+x,1+x],full:[x,x]};R.push(v,t+5,10);if(t<2010)assert.equal(R.action(v.ix),2);}
 const e=R.evidence();assert.equal(e.trainFirst,11);assert.equal(e.trainLast,1010);assert.equal(e.validationFirst,1011);assert.equal(e.validationLast,2010);assert.equal(e.gateAt,2015);assert.equal(e.phase,"admitted");assert.equal(R.action([1,1]),0);assert.equal(R.action([2,2]),1);
});
test("Latent recovery has identical chronology and preserves missing evidence",()=>{
 const R=createRecovery({...c,monitorRecovery:"latent"});
 for(let t=0;t<2001;t++){const x=t%2;R.push({time:t,x,ix:[1+x,1+x],full:[x,x]},t+1,-1);}
 assert.equal(R.evidence().phase,"admitted");assert.equal(R.action([0,0]),1); // prior=.5, fixed protective action is admissible at c=1.5
});
test("Integrated optional recovery preserves first four policies and delayed labels",()=>{
 const z={...c,m:2000,monitorRef:4000,monitorStress:"cross",monitorMin:20,steps:800,window:100,shortWindow:20,delay:5,updateEvery:10,changeAt:.25,shift:1,recoveryTrain:100,recoveryValidation:100};
 const unit={kind:"monitor",rep:0,shift:1},a=monitorStudy({...z,monitorRecovery:"off"},unit),b=monitorStudy(z,unit);
 assert.deepEqual(b.summary.slice(0,4),a.summary);assert.equal(b.summary.length,5);
 for(const v of b.events)if(v.eAlarm!==null&&v.recoveryPhase!=="admitted")assert.equal(v.actions[4],2);
 const e=b.recovery;if(e.trainFirst!==null)assert.ok(e.trainFirst>b.eAlarm);if(e.validationFirst!==null)assert.ok(e.validationFirst>e.trainLast);
});
