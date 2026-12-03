import test from "node:test";
import assert from "node:assert/strict";
import {config,runConfig} from "../../../gui/scripts/e2-multi-rare-campaign.mjs";
import {multiRareStudy,validateMultiRare,mixtureGrid} from "../../../gui/src/automaticDecisions/multiRareMC.js";
test("Eight analytic and fail-closed controls",()=>{for(let i=0;i<8;i++)runConfig(i,true);});
test("Exact support and mixture grid",()=>{const c=validateMultiRare(config(0,true)),G=mixtureGrid(c);assert.equal(G.length,15);for(const p of G){assert.ok(Math.abs(p.r+p.f+p.p-1)<1e-12);assert.ok(p.r>=c.mrDefensive-1e-12);}});
test("Replay and budget including independent pilot",()=>{const c=config(7,true),a=multiRareStudy(c),b=multiRareStudy(c);assert.deepEqual(a,b);assert.equal(new Set(a.summary.map(v=>v.totalGroupDraws)).size,1);assert.ok(a.audits.every(v=>v.hist.reduce((s,row)=>s+row.at(-1),0)===v.N));});
test("Invalid inputs fail closed",()=>{const c=config(0,true);for(const v of [{stress:"cross"},{family:"box"},{mrPilot:501},{mrDefensive:0},{mrGrid:0},{mrTilt:5},{mcN:999},{mrAudit:"true"}])assert.throws(()=>validateMultiRare({...c,...v}));});
