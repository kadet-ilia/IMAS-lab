import {fileURLToPath} from 'node:url'
import {mkdirSync as ensureDir} from 'node:fs'
// Each CLI writes only to the results directory of this experiment.
const outputDir=fileURLToPath(new URL('./results/',import.meta.url))
ensureDir(outputDir,{recursive:true})
process.chdir(outputDir)
import {generate,P} from './design.mjs'
import {temporalGrid} from '../../gui/src/e3Risk.mjs'
import {executeStudy} from '../../gui/src/research2027.js'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const cfg=JSON.parse(readFileSync(new URL('./protocol.json',import.meta.url)))
const seen=new Set()
generate(cfg.developmentSeed,cfg.developmentN,seen)
const inputs=generate(cfg.seed,cfg.N,seen)
const sync=executeStudy('probgraph',{riskLimit:.10,agents:30,runs:2500,seed:20270201,edgeProbability:.16,spread:.24,steps:6,criticalFraction:.33})
assert.equal(sync.rows.length,84)
console.log(sync.requirements)
writeFileSync('risk-sync.json',JSON.stringify({config:sync.config,requirements:sync.requirements,rows:sync.rows},null,2))
const records=inputs.map(c=>{
 const a=[0,.2,1].map(q=>temporalGrid({...c,P:P(c,q)},10,50))
 const [none,four,all]=a.map(r=>Math.round(r.minimum*100))
 assert(none>=four&&four>=all)
 for(const x of a)assert(x.curve.every((r,i)=>!i||r.H<=x.curve[i-1].H))
 return {id:c.id,none,four,all,upper:a[1].curve.map(r=>r.H)}
})
assert.equal(records.length,512)
for(const k of ['none','four','all'])console.log(k,records.reduce((s,x)=>s+x[k],0)/records.length,records.filter(x=>!x[k]).length)
console.log('improved',records.filter(x=>x.none>x.four).length,'excess',records.filter(x=>x.four>x.all).length)
writeFileSync('risk-temporal.json',JSON.stringify(records,null,1))
