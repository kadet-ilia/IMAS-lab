import test from 'node:test'
import assert from 'node:assert/strict'
import {solve,enumerate,validate} from '../../gui/src/temporalE3.mjs'
import {auditTemporal} from '../../gui/src/researchStatisticalAudit.js'
const c={edges:[[0,1],[1,2],[2,3],[0,2],[3,4]],K:4,start:[0],n:5}
test('E3 exact temporal graph',()=>{
 const x=solve(c)
 assert.deepEqual([x.L,x.H,x.yes,x.total],[0,.25,65,120])
 assert.deepEqual(Object.keys(x.witnesses).sort(),['01','12','23'])
 assert(auditTemporal(x).valid)
 assert.throws(()=>auditTemporal({...x,W:1}))
 assert.equal(solve({...c,P:['32']}).status,'above')
 assert.equal(solve({...c,P:['23']}).yes,5)
})
test('E3 threshold equality, repeated events, bounds',()=>{
 assert.equal(solve({...c,K:1},100).status,'above')
 assert.equal(solve({...c,edges:[[0,1],[0,1]],K:2},75).L,.75)
 assert.equal(solve(c,10,0).H,0)
 assert.equal(solve({...c,P:['01','12','23','34']},100,100).L,1)
 assert.throws(()=>enumerate(c,119))
 for(const P of [['01','10'],['06'],['11']])assert.throws(()=>validate({...c,P}))
 assert.throws(()=>validate({...c,start:[1,1]}))
})
test('E3 four comparisons are not universally sufficient',()=>{
 const e={n:6,edges:[[0,1],[0,2],[1,2],[1,3],[1,4],[1,5],[2,3]],start:[0],K:3}
 const keys=new Set()
 for(const cut of [26,38,44,47,49])for(const k of Object.keys(solve(e,cut).witnesses))keys.add(k)
 assert.equal(keys.size,5)
 const x=solve({...e,P:['02','03','04','05']})
 assert(x.W>0)
})
