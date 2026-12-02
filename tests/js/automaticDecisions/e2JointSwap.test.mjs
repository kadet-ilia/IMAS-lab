import test from "node:test";
import assert from "node:assert/strict";
import {swapFactor,jointSwapMonitor} from "../../../gui/src/automaticDecisions/jointSwapMonitor.js";
test("Swap pair has exact mean one under symmetric orientation",()=>{
 const w=a=>.5+3*a[0]+2*a[1]+7*a[0]*a[1];
 for(const a of [[0,0],[0,1],[1,0],[1,1]])for(const b of [[0,0],[0,1],[1,0],[1,1]])for(let g=0;g<2;g++){
  const u=a.slice(),v=b.slice();u[g]=b[g];v[g]=a[g];
  assert.ok(Math.abs(swapFactor(a,b,g,w)+swapFactor(u,v,g,w)-2)<1e-14);
 }
});
test("Joint swap monitor accumulates evidence on dependent vectors",()=>{
 const m=jointSwapMonitor([2,2],1000,.01,64);let z;
 for(let t=0;t<1000;t++)z=m.push(0,[t%2,t%2],t);
 assert.ok(z.alarm!==null);assert.ok(m.summary().tests.some(v=>v.first!==null));
});
