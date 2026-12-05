import test from "node:test";
import assert from "node:assert/strict";
import {PRESENTATION_KEY,METHOD_COLORS,PRIMARY_KPI_LIMIT,FIGURES_PER_PAGE,methodColor,seriesColor,panelRole,panelInitiallyOpen,figurePages,decisionMatrix} from "../../../gui/src/automaticDecisions/presentationCatalog.js";
test("R4 fixed palette by method identity",()=>{
 assert.equal(PRESENTATION_KEY,"imas-e2-presentation-v1");
 assert.equal(PRIMARY_KPI_LIMIT,6);assert.equal(FIGURES_PER_PAGE,3);
 assert.equal(Object.keys(METHOD_COLORS).length,12);
 for(const id of Object.keys(METHOD_COLORS)){
  assert.equal(methodColor(id),METHOD_COLORS[id]);assert.equal(methodColor("M"+id),METHOD_COLORS[id]);
  assert.equal(seriesColor("M"+id+" / MC",0),seriesColor("M"+id+" / MC",5));
 }
 assert.equal(methodColor("unknown"),"#6e7786");
});
test("R4 diagnostics closed but primary context, tables and export remain open",()=>{
 assert.equal(panelRole(null),"diagnostic");assert.equal(panelRole(null,"panel r27-summary-panel"),"table");
 for(const role of ["context","primary","support","table","conclusion","export"])assert.equal(panelInitiallyOpen(panelRole(role)),true);
 assert.equal(panelInitiallyOpen("diagnostic"),false);assert.throws(()=>panelRole("invalid"));
});
test("R4 pages cover every figure exactly once",()=>{
 for(let n=0;n<40;n++)for(const limit of [1,2,3,4]){
  const pages=figurePages(n,limit);
  assert.deepEqual(pages.flatMap(({from,to})=>Array.from({length:to-from},(_,i)=>from+i)),Array.from({length:n},(_,i)=>i));
  assert.ok(pages.every(p=>p.to-p.from<=limit));
 }
 assert.throws(()=>figurePages(4,5));assert.throws(()=>figurePages(-1));assert.throws(()=>figurePages(1.5));
});
test("R4 binary joint matrix preserves state marginals, automation and total mass",()=>{
 const row={threat_prior:.3,true_negative:.5,false:.1,miss:.05,true_positive:.2,coverage:.85};
 const matrix=decisionMatrix(row);
 assert.ok(matrix);const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12);
 close(matrix[0].reduce((a,b)=>a+b),.7);close(matrix[1].reduce((a,b)=>a+b),.3);
 close(matrix.flat().reduce((a,b)=>a+b),1);close(matrix[0][2]+matrix[1][2],.15);
 assert.equal(decisionMatrix({...row,coverage:.1}),null);
 assert.equal(decisionMatrix({...row,threat_prior:.1}),null);
 assert.equal(decisionMatrix({...row,false:null}),null);
 assert.equal(decisionMatrix(null),null);
 assert.deepEqual(decisionMatrix({threat_prior:0,true_negative:1,false:0,miss:0,true_positive:0,coverage:1}),[[1,0,0],[0,0,0]]);
});
