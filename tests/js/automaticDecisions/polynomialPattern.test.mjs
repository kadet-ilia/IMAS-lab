import test from "node:test";
import assert from "node:assert/strict";
import {polynomialPattern} from "../../../gui/src/automaticDecisions/polynomialPattern.js";
test("Quadratic library recovers a known interaction; confirmation cannot alter fit",()=>{
 const rows=Array.from({length:200},(_,i)=>{const a=(i%17)/17,b=(i*23%37)/37;return {factors:{a,b},gain:1+2*a-3*a*b+b*b};});
 const a=polynomialPattern(rows.slice(0,150),rows.slice(150),["a","b"]),b=polynomialPattern(rows.slice(0,150),rows.slice(150).map(r=>({...r,gain:0})),["a","b"]);
 assert.equal(a.model.degree,2);assert.ok(a.confirmation.rmse<1e-5);assert.deepEqual(a.model,b.model);assert.ok(b.confirmation.rmse>a.confirmation.rmse);
});