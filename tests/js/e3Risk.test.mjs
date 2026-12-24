import test from 'node:test'
import assert from 'node:assert/strict'
import {temporalGrid} from '../../gui/src/e3Risk.mjs'
import {executeStudy} from '../../gui/src/research2027.js'
test('E3 strict alarm threshold, impossible and baseline cases',()=>{
 const c={n:3,edges:[[0,1],[1,2]],start:[0],K:3}
 assert.equal(temporalGrid(c,25,50).minimum,.05)
 assert.equal(temporalGrid({...c,P:['10']},25,50).minimum,0)
 assert.equal(temporalGrid({...c,K:1},25,50).minimum,null)
 assert.equal(temporalGrid(c,0,50).minimum,null)
})
test('E3 risk grid, paired monotonicity and first admissible point',()=>{
 const x=executeStudy('probgraph',{agents:9,runs:55,criticalFraction:.3,riskLimit:.4})
 assert.equal(x.rows.length,84)
 for(const r of x.pairedRuns)assert(r.methods.every((v,i,a)=>!i||a[i-1].infectedCount>=v.infectedCount))
 for(const r of x.requirements){
  const g=x.rows.filter(y=>y.scenario===r.scenario)
  assert.equal(r.minimum,g.find(y=>y.riskUpper<.4)?.defense??null)
  assert(g.every(y=>y.riskUpper>=y.dangerProbability))
 }
 assert.equal(x.requirements[3].minimum,null)
 assert.throws(()=>executeStudy('probgraph',{riskLimit:1.2}))
})
