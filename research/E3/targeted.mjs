import {fileURLToPath} from 'node:url'
import {mkdirSync as ensureDir} from 'node:fs'
// Each CLI writes only to the results directory of this experiment.
const outputDir=fileURLToPath(new URL('./results/',import.meta.url))
ensureDir(outputDir,{recursive:true})
process.chdir(outputDir)
// Exploratory adaptive query policy. No access to the actual order until a pair is chosen.
import {readFileSync,writeFileSync} from 'node:fs'
import {base} from './design.mjs'
import {pairs,fits} from '../../gui/src/temporalE3.mjs'
const read=f=>JSON.parse(readFileSync(f))
const rows=read('manifest.json').blocks.flatMap(b=>JSON.parse(read(b.name).body).rows)
const keys=pairs('0123456')
const bits=base(rows[0].c).orders.map(s=>keys.reduce((m,k,i)=>fits(s,[k])?m|(1<<i):m,0))
function choose(ids,values){
 let best=Infinity,index=-1
 for(let j=0;j<21;j++){
  const lo=[129,129],hi=[-1,-1],n=[0,0]
  for(const i of ids){
   const b=bits[i]>>j&1,x=values[i]
   n[b]++;lo[b]=Math.min(lo[b],x);hi[b]=Math.max(hi[b],x)
  }
  if(!n[0]||!n[1])continue
  const w=hi[0]-lo[0],z=hi[1]-lo[1]
  const score=Math.max(w,z)*1e6+n[0]*w+n[1]*z
  if(score<best){best=score;index=j}
 }
 return index
}
function evaluate(c){
 const {orders,v,curves}=base(c),values=orders.map(s=>Number(v[s]))
 const truth=Number(v[c.ref])/128; let ids=orders.map((_,i)=>i),history=[]
 for(let j=0;j<4;j++){
  const k=choose(ids,values)
  if(k<0)break
  const answer=Number(fits(c.ref,[keys[k]]))
  ids=ids.filter(i=>(bits[i]>>k&1)===answer)
  const vals=ids.map(i=>values[i]/128)
  const L=Math.min(...vals),H=Math.max(...vals)
  if(L>truth||H<truth)throw Error('invalid')
  history.push({pair:keys[k],answer,L,H,W:H-L})
 }
 return {id:c.id,history,random:curves[1].W}
}
const data=rows.map(({c})=>evaluate(c))
writeFileSync('targeted.json',JSON.stringify(data))
const avg=f=>data.reduce((s,x)=>s+f(x),0)/data.length
console.log([0,1,2,3].map(i=>avg(x=>x.history[i].W)),avg(x=>x.random-x.history[3].W),avg(x=>Number(x.random<x.history[3].W)),avg(x=>Number(x.history[3].L<.1&&x.history[3].H>=.1)))


const k4=rows.map(({c})=>evaluate({...c,K:4}))
const stress=evaluate({id:'stress',edges:[[0,1],[0,2],[1,2],[1,3],[1,4],[1,5],[2,3]],start:[0],K:3,n:6,ref:'0123456',reveal:keys})
console.log(stress,k4.filter(x=>x.history[3].W>0).length,k4.reduce((s,x)=>s+x.history[3].W,0)/512)
writeFileSync('stress.json',JSON.stringify({stress,k4}))
