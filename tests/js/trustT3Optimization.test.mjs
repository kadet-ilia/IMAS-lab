import test from "node:test";
import assert from "node:assert/strict";
import {configT3,createDirectT3,stepDirectT3,summarizeDirectT3} from "../../gui/src/trustT3/core.js";
import {sequentialConfig,sequentialLower} from "../../gui/src/trustT3/sequential.js";
test("validated configuration reused but arbitrary frozen object revalidated",()=>{const c=configT3();assert.equal(configT3(c),c);assert.throws(()=>configT3(Object.freeze({q0:2})));const s=sequentialConfig();assert.equal(sequentialConfig(s),s);assert.throws(()=>sequentialConfig(Object.freeze({risk:-1})));});
test("mutable input and nested memory coefficients are not trusted caches",()=>{const raw={lambdas:[.8,.95,.99]};const c=configT3(raw);raw.lambdas[0]=.1;assert.equal(c.lambdas[0],.8);assert.equal(configT3(raw).lambdas[0],.1);assert.throws(()=>{c.lambdas[0]=.1;});});
test("validated and raw configurations produce identical results",()=>{const raw={agents:50,horizon:100},c=configT3(raw);let a=createDirectT3(raw),b=createDirectT3(c);for(let t=0;t<100;t++){const e=t%5?{verified:true,q:.91,weight:.8}:null;a=stepDirectT3(a,e,raw);b=stepDirectT3(b,e,c);assert.deepEqual(a,b);assert.deepEqual(summarizeDirectT3(a,raw),summarizeDirectT3(b,c));}const sc=sequentialConfig(raw);for(let t=1;t<=100;t++)assert.equal(sequentialLower(t,t*.92,raw),sequentialLower(t,t*.92,sc));});
