import {fileURLToPath} from 'node:url'
import {mkdirSync as ensureDir} from 'node:fs'
// Each CLI writes only to the results directory of this experiment.
const outputDir=fileURLToPath(new URL('./results/',import.meta.url))
ensureDir(outputDir,{recursive:true})
process.chdir(outputDir)
import {readFileSync,writeFileSync,existsSync,mkdirSync,renameSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {generate,base,P,qs} from './design.mjs'
import {random,shuffle,evaluator,enumerate,select,relations,bounds,fits} from '../../gui/src/temporalE3.mjs'
const hash=x=>createHash('sha256').update(x).digest('hex')
const cfg=JSON.parse(readFileSync(new URL('./protocol.json',import.meta.url)))
const revision=hash(['protocol.json','campaign.mjs','design.mjs','../../gui/src/temporalE3.mjs'].map(x=>readFileSync(new URL(x,import.meta.url),'utf8').replace(/\r\n/g,'\n')).join('\n'))
const seen=new Set()
generate(cfg.developmentSeed,cfg.developmentN,seen)
const inputs=generate(cfg.seed,cfg.N,seen)
function conflict(os,v,set){
 const m=new Map()
 for(const s of os){
  let k=0
  for(const [a,b] of set)k=2*k+Number(s.indexOf(a)<s.indexOf(b))
  const z=m.get(k)||[0,0]
  z[Number(v[s]*100n>=1280n)]++
  m.set(k,z)
 }
 return [...m.values()].reduce((t,[a,b])=>t+(a*b?a+b:0),0)/os.length
}
function run(c,seed){
 const t=performance.now(),{orders,v,den,curves}=base(c)
 const os=orders.filter(s=>fits(s,P(c,.2))),r=random(seed)
 const truth=Number(v[c.ref])/128
 for(const [i,b] of curves.entries()){
  assert(b.L<=truth&&b.H>=truth)
  if(i)assert(curves[i-1].L<=b.L&&curves[i-1].H>=b.H)
 }
 assert.equal(curves[4].W,0)
 const known=qs.map(q=>21-relations(c,orders.filter(s=>fits(s,P(c,q)))).U.length)
 const {U,C}=relations(c,os),t1=performance.now()
 const w=select(os,v,den),t2=performance.now()
 const filtered=select(os,v,den,10,C),t3=performance.now()
 assert.deepEqual(w,filtered)
 const M=Object.keys(w)
 assert.equal(conflict(os,v,M),0)
 for(const x of M)assert(conflict(os,v,M.filter(y=>x!==y))>0)
 let rand=0
 for(let j=0;j<100;j++)rand+=conflict(os,v,shuffle(C,r).slice(0,M.length))/100
 function variant(variantOrders,config,p=1,d=2,paired=false){
  const ev=evaluator(config,p,d),z=Object.fromEntries(variantOrders.map(s=>[s,ev.calc(s)]))
  const b=bounds(variantOrders,z,ev.den)
  const out={...b,M:Object.keys(select(variantOrders,z,ev.den))}
  if(paired){
   assert.equal(ev.den%den,0n); const dv=Object.fromEntries(os.map(s=>[s,v[s]*(ev.den/den)-z[s]]))
   const delta=bounds(os,dv,ev.den),lo=Math.max(0,curves[1].L-b.H),hi=curves[1].H-b.L
   assert(delta.L>=lo-1e-12&&delta.H<=hi+1e-12)
   out.delta={...delta,lo,hi,map:[5,10,15].map(cut=>({cut,M:Object.keys(select(os,dv,ev.den,cut)),resolved:bounds(os,dv,ev.den,cut).status!=='unknown'&&(lo<cut/100&&hi>=cut/100)}))}
  }
  return out
 }
 const local=c.reveal.filter(([a,b])=>c.edges[a].some(u=>c.edges[b].includes(u)))
 const variants={p24:variant(os,c,6,25),p75:variant(os,c,3,4),k2:variant(os,{...c,K:2}),k4:variant(os,{...c,K:4}),
 source1:variant(os,{...c,start:[1]}),two:variant(os,{...c,start:[0,1]}),
 repeat:variant(os,{...c,edges:[...c.edges.slice(0,6),c.edges[0]]}),
 queues:variant(orders.filter(s=>fits(s,local)),c),eta38:variant(os,c,31,100,true),eta68:variant(os,c,16,100,true)}
 const degree=c.edges.filter(([a])=>!a).length
 const sync=1-(1+degree)/2**degree
 return {c,truth,sync,curves,known,U,C,M,w,rand,variants,thresholds:[5,10,15].map(k=>Object.keys(select(os,v,den,k))),
 gain:100*(curves[0].W-curves[1].W),ms:[t2-t1,t3-t2,performance.now()-t],rss:process.memoryUsage().rss}
}
mkdirSync('blocks',{recursive:true})
const manifest={revision,node:process.version,blocks:[]}
for(let i=0;i<inputs.length;i+=16){
 const name='blocks/'+i+'.json',chunk=inputs.slice(i,i+16)
 if(!existsSync(name)){
  const rows=chunk.map((c,j)=>run(c,cfg.seed+i+j))
  const body=JSON.stringify({revision,rows})
  writeFileSync(name+'.tmp',JSON.stringify({hash:hash(body),body}))
  renameSync(name+'.tmp',name)
 }
 const {hash:digest,body}=JSON.parse(readFileSync(name))
 assert.equal(hash(body),digest)
 const block=JSON.parse(body)
 assert.equal(block.revision,revision)
 assert.deepEqual(block.rows.map(x=>x.c),chunk)
 manifest.blocks.push({name,digest})
 console.log(i+16)
}
writeFileSync('manifest.json',JSON.stringify(manifest,null,2))
