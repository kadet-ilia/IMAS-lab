import fs from "node:fs";
import path from "node:path";
import {CAMPAIGN_SCHEMA,CONFIGS,FULL_REPS} from "./optimization-p2-campaign.mjs";
const dir=process.argv[2]??".",out=process.argv[3]??"e2-optimization-p2-complete.json";
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);}
const names=walk(dir).filter(v=>/p2-\d+-summary\.json$/.test(v)),units=names.flatMap(v=>{const x=JSON.parse(fs.readFileSync(v,"utf8"));if(x.schema!==CAMPAIGN_SCHEMA||x.mode!=="full"||x.reps!==FULL_REPS)throw Error("Incompatible shard "+v);return x.units;});
const keys=new Set(),seeds=new Set();for(const u of units){
 const key=u.index+":"+u.rep;if(keys.has(key)||!Number.isInteger(u.index)||!Number.isInteger(u.rep)||u.index<0||u.index>=CONFIGS||u.rep<0||u.rep>=FULL_REPS)throw Error("Unexpected/duplicate unit "+key);keys.add(key);
 if(u.scenario.N!==[4,6,8,12][u.index>>4]||u.scenario.strict!==!!(u.index&8)||u.scenario.correlated!==!!(u.index&4)||u.scenario.queue!==!!(u.index&2)||u.scenario.strongStress!==!!(u.index&1))throw Error("Mismatched frozen scenario "+key);
 const expected=u.scenario.N<=6?["exact","graph","local","nsga2"]:["graph","local","nsga2"];
 if(u.algorithms.length!==expected.length||expected.some(m=>!u.algorithms.some(a=>a.algorithm===m)))throw Error("Missing algorithm "+key);
 const sample=u.algorithms[0].seeds;
 if(sample.length!==5||sample.some(v=>!Number.isSafeInteger(v))||u.algorithms.some(a=>JSON.stringify(a.seeds)!==JSON.stringify(sample)))throw Error("Unpaired algorithms "+key);
 for(const seed of sample){if(seeds.has(seed))throw Error("Repeated sample stream "+seed);seeds.add(seed);}
}
if(keys.size!==CONFIGS*FULL_REPS)throw Error("Incomplete campaign "+keys.size+"/"+CONFIGS*FULL_REPS);
const flat=units.flatMap(u=>u.algorithms.map(r=>({...r,scenario:u.scenario,index:u.index,rep:u.rep}))),mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null,fin=Number.isFinite;
const byAlgorithm=[...new Set(flat.map(r=>r.algorithm))].map(algorithm=>{const a=flat.filter(r=>r.algorithm===algorithm),s=a.filter(r=>r.id!==null),g=s.filter(r=>fin(r.gap));return {algorithm,units:a.length,admitted:s.length,strictAdmitted:s.filter(r=>r.scenario.strict).length,testConfirmed:s.filter(r=>r.testStatus==="feasible").length,positiveGain:s.filter(r=>r.gain>0).length,negativeGain:s.filter(r=>r.gain<0).length,positiveLower:s.filter(r=>r.gainLow>0).length,meanGain:mean(s.map(r=>r.gain).filter(fin)),meanGap:mean(g.map(r=>r.gap)),maxGap:g.length?Math.max(...g.map(r=>r.gap)):null,exactMatches:g.filter(r=>r.gap<=1e-10).length,compared:g.length,meanRecall:mean(g.map(r=>r.recall).filter(fin)),rules:a.reduce((n,r)=>n+r.rules,0),candidates:a.reduce((n,r)=>n+r.candidates,0)};});
const result={schema:CAMPAIGN_SCHEMA,mode:"full",complete:true,configurations:CONFIGS,reps:FULL_REPS,units:units.length,algorithmRuns:flat.length,uniqueSampleStreams:seeds.size,byAlgorithm,records:units,operationalApproval:false};
fs.writeFileSync(out,JSON.stringify(result,null,2));console.log(JSON.stringify({...result,records:undefined},null,2));
