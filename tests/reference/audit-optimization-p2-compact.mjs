// Read-only audit of the historical compact P2 campaign. This does not
// reconstruct fitted policies, replay experiments or validate primary histograms.
import fs from "node:fs";
import path from "node:path";
const dir=process.argv[2]??"research/automatic-decisions";
const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name),"utf8"));
const inputs=[0,8,16,20,24,28,32,40,48,56].map(i=>read("optimization-p2-full-"+i+".json"));
const expected=read("optimization-p2-full-summary.json");
export function auditCompact(inputs,old){
 const units=inputs.flatMap(v=>v.units),seen=new Set(),streams=new Set(),flat=[];
 let checks=0;const ok=(a,msg)=>{if(!a)throw Error(msg);checks++;};
 const eq=(a,b,msg)=>ok(typeof a==="number"&&typeof b==="number"?Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)):a===b,msg);
 for(const u of units){
  const {index:i,rep:r,scenario:s,algorithms:A}=u,key=i+":"+r;
  ok(Number.isInteger(i)&&i>=0&&i<64&&Number.isInteger(r)&&r>=0&&r<5&&!seen.has(key),"unique unit "+key);seen.add(key);
  eq(s.N,[4,6,8,12][i>>4],"size");eq(s.strict,!!(i&8),"strict");eq(s.correlated,!!(i&4),"correlation");eq(s.queue,!!(i&2),"queue");eq(s.strongStress,!!(i&1),"stress");
  const methods=s.N<=6?["exact","graph","local","nsga2"]:["graph","local","nsga2"];
  ok(A.length===methods.length&&new Set(A.map(a=>a.algorithm)).size===A.length&&methods.every(v=>A.some(a=>a.algorithm===v)),"algorithms");
  const seeds=A[0].seeds;ok(seeds.length===5&&A.every(a=>JSON.stringify(a.seeds)===JSON.stringify(seeds)),"paired streams");
  for(const seed of seeds){ok(Number.isSafeInteger(seed)&&!streams.has(seed),"unique seed");streams.add(seed);}
  const exact=A.find(a=>a.algorithm==="exact");
  for(const a of A){
   flat.push({...a,s,index:i,rep:r});
   if(a.id!==null){
    ok(!s.strict&&[3,4,6,7,8,9,11].includes(a.method),"admitted method");
    ok(Number.isFinite(a.objective)&&a.objective<=3+1e-12&&a.tight>=.1-1e-12&&a.fnUpper<=.65+1e-12&&a.fpUpper<=.65+1e-12&&a.cost<=100+1e-12,"loose gates");
    ok(a.robustRadius>=.05-1e-12,"TV radius");
    if(s.queue)ok(a.queueWait<=.15&&a.staff>=1&&a.staff<=3,"queue gate");else eq(a.staff,0,"staff disabled");
    if(exact){ok(exact.id!==null,"exact admission");const gap=a.objective-exact.objective;ok(gap>=-1e-12,"negative gap");eq(a.gap,Math.max(0,gap),"exact gap");}else eq(a.gap,null,"unavailable gap");
    ok(a.gainLow<=a.gain&&a.gain<=a.gainHigh,"paired interval");
   }else{eq(a.objective,null,"absent objective");eq(a.gap,null,"absent gap");eq(a.gain,null,"absent gain");}
  }
 }
 eq(seen.size,320,"unit total");eq(streams.size,1600,"stream total");eq(flat.length,1120,"run total");
 const selected=flat.filter(a=>a.id!==null),sum=(a,k)=>a.reduce((s,v)=>s+v[k],0),mean=(a,k)=>a.length?sum(a,k)/a.length:null;
 const actual={units:seen.size,algorithms:flat.length,uniqueSampleStreams:streams.size,admitted:selected.length,strictRuns:flat.filter(a=>a.s.strict).length,strictAdmissions:selected.filter(a=>a.s.strict).length,looseRuns:flat.filter(a=>!a.s.strict).length,looseAdmissions:selected.filter(a=>!a.s.strict).length,ruleEvaluations:sum(flat,"rules"),candidateEvaluations:sum(flat,"candidates"),testConfirmed:selected.filter(a=>a.testStatus==="feasible").length,positiveGain:selected.filter(a=>a.gain>0).length,negativeGain:selected.filter(a=>a.gain<0).length,zeroGain:selected.filter(a=>a.gain===0).length,confirmedGain:selected.filter(a=>a.gainLow>0).length,meanGain:mean(selected,"gain"),stressWithin:selected.filter(a=>a.stressWithinRadius).length};
 for(const [k,v] of Object.entries(actual))eq(v,old[k],"summary "+k);
 const margins=flat.flatMap(v=>v.marginal).filter(v=>Number.isFinite(v.gain)),counts={total:margins.length,positive:margins.filter(v=>v.gain>1e-12).length,negative:margins.filter(v=>v.gain< -1e-12).length,zero:margins.filter(v=>Math.abs(v.gain)<=1e-12).length};
 for(const k of Object.keys(counts))eq(counts[k],old.marginal[k],"marginal "+k);
 for(const a of old.byAlgorithm){const rows=flat.filter(r=>r.algorithm===a.algorithm),s=rows.filter(r=>r.id!==null),g=s.filter(r=>Number.isFinite(r.gap));eq(rows.length,a.units,"algorithm units");eq(s.length,a.admitted,"algorithm admitted");eq(sum(rows,"rules"),a.rules,"algorithm rules");eq(sum(rows,"candidates"),a.candidates,"algorithm projects");eq(mean(g,"gap"),a.meanGap,"algorithm mean gap");eq(Math.max(...g.map(x=>x.gap)),a.maxGap,"algorithm max gap");eq(g.filter(x=>x.gap<=1e-10).length,a.exactMatches,"algorithm exact matches");eq(mean(g,"recall"),a.meanRecall,"algorithm recall");}
 for(const [m,v] of Object.entries(old.methodCounts))eq(selected.filter(a=>a.method===Number(m)).length,v,"method count");
 // The source is frozen. Every shard must identify the same source and plan.
 for(const shard of inputs){eq(shard.source,old.source,"source revision");eq(shard.schema,old.schema,"schema");eq(shard.reps,5,"repetitions");}
 return {scope:"compact_archive_consistency_only",checks,actual,marginal:counts,source:old.source,fullIndependentArithmeticAccepted:false,operationalApproval:false};
}
console.log(JSON.stringify(auditCompact(inputs,expected),null,2));
