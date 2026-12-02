import test from "node:test";
import assert from "node:assert/strict";
import {config,runConfig} from "../../../gui/scripts/e2-robust-voi-campaign.mjs";
import {boxExtreme,tvExtreme,validateVOI,potentialLaw,eventTable,solveVOI,executeVOI,robustVOIStudy} from "../../../gui/src/automaticDecisions/robustInformation.js";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" != "+b);
test("Box simplex and fixed TV extrema including structural constant",()=>{
 near(boxExtreme([0,2,5],[.1,.2,.1],[.5,.5,.5]),3.3);
 near(boxExtreme([0,2,5],[.1,.2,.1],[.5,.5,.5],false),1.3);
 near(tvExtreme([.2,.3,.5],[0,2,5],.3),4.4);
 near(tvExtreme([.2,.3,.5],[0,2,5],.3,false),1.6);
 near(tvExtreme([.2,.3,.5],[2,2,2],1),2);
});
test("Potential responses, history masses and individual resource validation",()=>{
 const c=validateVOI(config(0,true)),P=potentialLaw(c);
 near(P[0][0],1);near(P[1][4],1);
 const counts=P.map(p=>p.map(v=>Math.round(c.m*v))),T=eventTable(c,counts);
 assert.deepEqual(T.states[0].n,[c.m,c.m]);
 assert.deepEqual(T.states[1].n,[c.m,0]);assert.deepEqual(T.states[2].n,[0,c.m]);
 const a=solveVOI(c,T,"active_robust");
 assert.equal(a.root.query,1);assert.equal(executeVOI(c,a,[0,0]).action,0);assert.equal(executeVOI(c,a,[1,1]).action,1);
 assert.throws(()=>validateVOI({...c,voiSources:[]}));
});
test("Seven predeclared controls, including resource and technical fail closed",()=>{
 for(let i=0;i<7;i++)assert.equal(runConfig(i,1,true).runs.length,1);
});
test("Common-law risk bounds and deterministic selection across fresh calibrations",()=>{
 for(let i=0;i<8;i++){const r=robustVOIStudy(config(i));assert.equal(r.summary.length,6);assert.equal(r.summary.filter(v=>v.selected).length,1);assert.equal(r.policies.find(p=>p.mode===r.selected).eligible,true);}
});
