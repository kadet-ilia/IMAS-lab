import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../../gui/src/trustT3/core.js";

const cfg={horizon:500,agents:21};
const advance=(s,q,n,c=cfg)=>{for(let i=0;i<n;i++)s=t.stepDirectT3(s,q===null?null:{q,weight:1,verified:true},c);return s;};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
const group=(id,mu,weight=1)=>({id,mu,lower:Math.max(0,mu-.05),upper:Math.min(1,mu+.05),weight});

test("configuration validation",()=>{assert.throws(()=>t.configT3({lambdas:[.99,.95,.8]}));assert.throws(()=>t.configT3({systemRisk:1}));});
test("prior and no evidence",()=>{const x=t.summarizeDirectT3(t.createDirectT3(cfg),cfg);close(x.mu,.5);assert.equal(x.lower,0);assert.equal(x.upper,1);assert.equal(x.neff,0);assert.equal(x.age,Infinity);});
test("single observation exact recurrence",()=>{const s=advance(t.createDirectT3(cfg),.8,1);close(s.channels[0].p,.8);close(s.channels[0].f,.2);close(s.channels[0].m,1);close(s.channels[0].v,1);});
test("mass and ESS closed form",()=>{const s=advance(t.createDirectT3(cfg),.9,100);for(const x of s.channels){close(x.m,(1-x.lambda**100)/(1-x.lambda));close(x.v,(1-x.lambda**200)/(1-x.lambda*x.lambda));}});
test("missing evidence decays mass but not ESS",()=>{const s=advance(t.createDirectT3(cfg),.9,50),a=t.summarizeDirectT3(s,cfg),b=t.summarizeDirectT3(advance(s,null,10),cfg);assert.ok(b.mass<a.mass);close(a.neff,b.neff);assert.equal(b.age,10);assert.ok(b.upper-b.lower>=a.upper-a.lower);});
test("constant empirical quality does not trigger adaptation",()=>{const x=t.summarizeDirectT3(advance(t.createDirectT3(cfg),.92,30),cfg);close(x.eta,0);});
test("degradation selects fast memory",()=>{const s=advance(t.createDirectT3(cfg),.92,70);const x=t.summarizeDirectT3(advance(s,.1,10),cfg);assert.ok(x.eta>.5);assert.ok(x.channels[0].mu<x.channels[2].mu);});
test("invalid or unverified evidence rejected",()=>{const s=t.createDirectT3(cfg);for(const e of [{q:NaN,weight:1,verified:true},{q:1.1,weight:1,verified:true},{q:.9,weight:1,verified:false},{q:.9,weight:0,verified:true}])assert.throws(()=>t.stepDirectT3(s,e,cfg));});
test("fixed horizon and memory consistency",()=>{const s=advance(t.createDirectT3({horizon:1}),.9,1,{horizon:1});assert.throws(()=>t.stepDirectT3(s,null,{horizon:1}));assert.throws(()=>t.summarizeDirectT3(s,{lambdas:[.7,.95,.99]}));});
test("weighted median range",()=>{assert.equal(t.weightedMedianT3([0,.8,.9],[1,1,1]),.8);assert.throws(()=>t.weightedMedianT3([0],[0]));});
test("Byzantine group weight cap",()=>{const r=t.robustReputationT3([group("a",.8),group("b",.9),group("c",.85),group("d",0,1e9),group("e",0,1e9)],{badBound:2,weightRatio:2});assert.equal(r.ratio,1);assert.ok(r.mu>=.8&&r.mu<=.9);assert.ok(r.worstShare<.5);});
test("quorum loss abstains",()=>{assert.equal(t.robustReputationT3([group("a",.8),group("b",.9)],{badBound:1}).available,false);});
test("duplicate groups rejected",()=>{assert.throws(()=>t.robustReputationT3([group("a",.8),group("a",.9)],{badBound:0}));});
test("fused interval and conflict",()=>{const d={mu:.2,lower:.1,upper:.3,neff:10},r={available:true,mu:.8,lower:.7,upper:.9,neff:10};const x=t.fuseT3(d,r);close(x.mu,.5);close(x.lower,.4);close(x.upper,.6);close(x.conflict,.4);assert.equal(t.fuseT3(null,null).available,false);});
test("detector bound, constant degradation, latch",()=>{const c={...cfg,horizon:100};let s=t.createDetectorT3(c);const n=t.detectionDelayBoundT3(.1,0,c);assert.ok(n>0);for(let i=0;i<n;i++){s=t.stepDetectorT3(s,.1,c);if(i<n-1)assert.equal(s.latched,false);}assert.equal(s.latched,true);s=t.stepDetectorT3(s,.99,c);assert.equal(s.latched,true);});
test("missing detector evidence is neutral",()=>{let s=t.stepDetectorT3(t.createDetectorT3(cfg),.1,cfg);const a=t.stepDetectorT3(s,null,cfg);close(a.s,s.s);assert.equal(a.observations,s.observations);});
test("nominal detector and nonpositive drift",()=>{let s=t.createDetectorT3(cfg);for(let i=0;i<100;i++)s=t.stepDetectorT3(s,.92,cfg);assert.equal(s.s,0);assert.equal(s.latched,false);assert.equal(t.detectionDelayBoundT3(.92,0,cfg),null);});
test("drift penalty and conditional bounds",()=>{const s=advance(t.createDirectT3(cfg),.9,100),a=t.summarizeDirectT3(s,cfg),c={...cfg,maxDrift:.01},b=t.summarizeDirectT3(advance(t.createDirectT3(c),.9,100,c),c);assert.ok(b.lower<=a.lower&&b.upper>=a.upper);});

test("mixed ESS equals explicit normalized history weights",()=>{const s=advance(advance(t.createDirectT3(cfg),.92,50),.45,3),x=t.summarizeDirectT3(s,cfg);const n=s.tick,raw=l=>Array.from({length:n},(_,i)=>l**(n-i-1)),f=raw(.8),m=raw(.95),sum=a=>a.reduce((s,v)=>s+v,0);const v=f.map((w,i)=>x.eta*w/sum(f)+(1-x.eta)*m[i]/sum(m));close(x.neff,1/sum(v.map(w=>w*w)));});
test("nominal ESS uses medium channel and strict admission not certified",()=>{const c=t.configT3(),x=t.summarizeDirectT3(advance(t.createDirectT3(c),.92,100,c),c);close(x.eta,0);close(x.neff,x.channels[1].neff);assert.ok(x.neff>10);assert.ok(x.lower<.6);});
test("risk and horizon cannot be changed mid-run",()=>{const s=t.createDirectT3(cfg);assert.throws(()=>t.stepDirectT3(s,null,{...cfg,systemRisk:.1}));assert.throws(()=>t.summarizeDirectT3(s,{...cfg,horizon:501}));const d=t.createDetectorT3(cfg);assert.throws(()=>t.stepDetectorT3(d,.9,{...cfg,margin:.1}));});
