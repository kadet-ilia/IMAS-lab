import {fileURLToPath} from 'node:url'
import {mkdirSync as ensureDir} from 'node:fs'
// Each CLI writes only to the results directory of this experiment.
const outputDir=fileURLToPath(new URL('./results/',import.meta.url))
ensureDir(outputDir,{recursive:true})
process.chdir(outputDir)
import {readFileSync,writeFileSync} from 'node:fs'
import {solve,random,enumerate,alphabet,evaluator,fits,shuffle} from '../../gui/src/temporalE3.mjs'
import {propagate} from '../../gui/src/research2027.js'
import assert from 'node:assert/strict'
const read=f=>JSON.parse(readFileSync(f))
const rows=read('manifest.json').blocks.flatMap(b=>JSON.parse(read(b.name).body).rows)
const r=random(724637)
for(const {c} of rows.slice(0,100)){
 const tape=Array.from({length:6},()=>c.edges.map(()=>r()))
 let active=new Set(c.start),h=[1]
 for(const z of tape){
  active=new Set([...active,...c.edges.filter(([a],i)=>active.has(a)&&z[i]<.5).map(e=>e[1])])
  h.push(active.size)
 }
 assert.deepEqual(propagate(6,c.edges,[0],null,.5,6,0,tape).history,h)
}
// Closed form at K=3 with distinct directed channels and source 0.
let tested=0,local=0
for(const {c} of rows){
 const d=c.edges.filter(([a])=>!a).length
 const paths=c.edges.flatMap(([a,b],i)=>a?[]:c.edges.flatMap(([u,v],j)=>u===b&&v?[[i,j]]:[]))
 const {calc}=evaluator(c)
 for(const s of enumerate(c)){
  const counts={}
  for(const [i,j] of paths)if(s.indexOf(i)<s.indexOf(j))counts[i]=(counts[i]||0)+1
  const exact=1-2**(-d)*(1+c.edges.reduce((z,[a],i)=>z+(a?0:2**(-(counts[i]||0))),0))
  assert.equal(exact,Number(calc(s))/128);tested++
  // G for each forward adjacent two-edge path: a single path term changes.
  for(const [i,j] of paths)if(s.includes(''+i+j)){
   assert.equal(exact-Number(calc(s.replace(''+i+j,''+j+i)))/128,2**(-d-counts[i]))
   local++
  }
 }
}
const scale=[]
for(let m=8;m<=12;m++)for(const width of [2,3,m]){
 const ids=alphabet.slice(0,m), P=[]
 for(let i=width;i<m;i++)P.push(ids[i-width]+ids[i])
 const c={P,n:30,K:3,start:[0],edges:[...ids].map((_,i)=>[i,i+1])}
 const t=performance.now()
 try{
  const x=solve(c)
  scale.push({m,width,N:x.total,L:x.L,H:x.H,ms:performance.now()-t})
 }catch(e){if(!e.message.includes('Лимит'))throw e;scale.push({m,width,status:'unknown',ms:performance.now()-t})}
}
// Separate in-memory test stand: source 0, validators 1,2,3 and majority coordinator 4.
// Packet contents are a binary decision. Hidden channel errors come from fixed synthetic trials.
const edges=[[0,1],[0,2],[0,3],[1,2],[2,3],[3,1],[1,4],[2,4],[3,4]]
function trace(order){
 const a=[1,0,0,0],votes=[],log=[]
 for(const i of order){
  const [u,v]=edges[i],sent=a[u]
  if(v===4)votes.push(sent)
  else if(sent)a[v]=Number(r()<.4)||a[v]
  log.push([i,u,v,sent,v===4?null:a[v]])
 }
 return {log,y:Number(votes.reduce((s,x)=>s+x,0)>=2)}
}
const train=Array.from({length:300},()=>trace(shuffle('012345',r).join('')+'678'))
// Estimate per-channel probability using only direct trials before secondary contacts.
const eligible=train.flatMap(({log})=>log.filter(([,u,v],i)=>u===0&&!log.slice(0,i).some(e=>e[2]===v)))
const fit=eligible.reduce((s,x)=>s+x[4],0)/eligible.length
const hold=[]
for(let j=0;j<100;j++){
 const order=shuffle('012345',r).join('')+'678'
 if(hold.some(x=>x.order===order)||train.some(x=>x.log.map(z=>z[0]).join('')===order)){j--;continue}
 const trials=Array.from({length:50},()=>trace(order))
 const model={edges:edges.slice(0,6),n:4,K:3,start:[0],P:[]}
 const ev=evaluator(model,Math.round(fit*10000),10000)
 const pred=Number(ev.calc(order.slice(0,6)))/Number(ev.den)
 const y=trials.reduce((s,t)=>s+t.y,0)/50
 const hidden={...model,P:[order.slice(0,2),order.slice(2,4),order.slice(4,6)]}
 const x=solve(hidden,10,Math.round(fit*100))
 const rounded=Number(evaluator(model,Math.round(fit*100),100).calc(order.slice(0,6)))/1e12
 assert(x.L<=rounded&&rounded<=x.H)
 hold.push({order,pred,y,brier:y*(1-pred)**2+(1-y)*pred**2,W:x.W})
}
const mean=k=>hold.reduce((s,z)=>s+z[k],0)/hold.length
const report={tested,local,scale,stand:{fit,training:eligible.length,pred:mean('pred'),observed:mean('y'),brier:mean('brier'),W:mean('W')}}
console.log(JSON.stringify(report))
writeFileSync('bench.json',JSON.stringify({...report,hold,trainingSample:train[0]},null,2))
