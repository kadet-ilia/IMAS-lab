import {STUDY_DEFS,runProbGraph} from '../../gui/src/research2027.js'
import assert from 'node:assert/strict'
const config=STUDY_DEFS.find(d=>d.id==='probgraph').defaults
const {rows,pairedRuns}=runProbGraph(config)
const violations=pairedRuns.filter(({methods:m})=>m.some((x,i)=>i>0&&x.infectedCount>m[i-1].infectedCount)).length
assert.equal(violations,0)
// Separate sequential contact model. Integer probability masses, denominator 100^5.
const edges=[[0,1],[1,2],[2,3],[0,2],[3,4]]
const ids=edges.map((_,i)=>String(i))
function orders(xs){
 return xs.length?xs.flatMap(x=>orders(xs.filter(y=>y!==x)).map(rest=>x+rest)):['']
}
function risk(order,p){
 let mass=0
 for(let mask=0;mask<32;mask++){
  let w=1
  const active=new Set([0])
  for(const e of order){
   const [u,v]=edges[e], ok=mask&(1<<e)
   w*=ok?p:100-p
   if(ok&&active.has(u))active.add(v)
  }
  if(active.size>=4)mass+=w
 }
 return mass
}
const runs=orders(ids).map(order=>{
 const base=risk(order,50), protectedMass=risk(order,31)
 return {order,base,protectedMass,delta:base-protectedMass}
})
const pairs=ids.flatMap(i=>ids.filter(j=>j>i).map(j=>i+j))
const range=a=>[Math.min(...a),Math.max(...a)]
function check(cut,field="delta",sample=runs){
 const labels=new Map(sample.map(r=>[r.order,Number(r[field]>=cut)]))
 const witnesses={}
 for(const [s,y] of labels)for(let i=0;i<4;i++){
  const t=s.slice(0,i)+s[i+1]+s[i]+s.slice(i+2)
  if(labels.has(t)&&labels.get(t)!==y)witnesses[[s[i],s[i+1]].sort().join('')]=[s,t]
 }
 const keys=Object.keys(witnesses).sort()
 function sufficient(set){
  const seen=new Map()
  for(const [s,y] of labels){
   const k=set.map(([a,b])=>Number(s.indexOf(a)<s.indexOf(b))).join('')
   if(seen.has(k)&&seen.get(k)!==y)return false
   seen.set(k,y)
  }
  return true
 }
 assert(sufficient(keys))
 let count=0
 for(let mask=0;mask<1024;mask++){
  const subset=pairs.filter((_,i)=>mask&(1<<i))
  if(sufficient(subset)){
   assert(keys.every(k=>subset.includes(k)))
   count++
  }
 }
 assert.equal(count,2**(10-keys.length))
 return {cut,positive:[...labels.values()].reduce((a,b)=>a+b),keys,witnesses,count}
}
const partialOrders=pairs.flatMap(pair=>[pair,[...pair].reverse().join('')]).map(before=>{
 const sample=runs.filter(r=>r.order.indexOf(before[0])<r.order.indexOf(before[1]))
 assert.equal(sample.length,60)
 return {before,range:range(sample.map(r=>r.base)),risk:check(1e9,"base",sample)}
})

console.log(JSON.stringify({config,violations,events:rows.map(r=>r.dangerEvents),edges,denominator:1e10,
 ranges:['base','protectedMass','delta'].map(k=>range(runs.map(r=>r[k]))),
 partialOrders,riskCheck:check(1e9,"base"),checks:[.05,.10,.15,.20,.25].map(x=>check(Math.round(x*1e10))),runs},null,2))
