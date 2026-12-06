import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
// Independent arithmetic verification of compact, frozen P2 capacity records.
// Does not rerun or import the production queue, POMDP, or statistics modules.
export function auditCapacityArchive(chunks,groupArchives,summary,frozen){
 const check=(b,m)=>{if(!b)throw Error(m)},F=Number.isFinite,avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 const close=(x,y,m)=>check(x===null||y===null?x===y:F(x)&&F(y)&&Math.abs(x-y)<=1e-9*Math.max(1,Math.abs(x),Math.abs(y)),m+": "+x+" / "+y);
 const loads=[.6,1,1.4],slas=[.1,.25,.6],stresses=["nominal","compound"],phases=["pilot","confirm"],reps={pilot:12,confirm:64};
 const ids=["A","AB","ABR-reserve","ABR-permanent"].flatMap(r=>["fixed-0.35","fixed-0.65","fixed-0.95","deadline"].map(p=>r+"/"+p));
 const limits={coverage:.25,failureAll:.15,endFN:.25,endFP:.20,slaSuccess:.85,lossIncludingDrain:2.5},minimum=new Set(["coverage","slaSuccess","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign","availableCapacity"]);
 const fields=[...Object.keys(limits),"timelyCorrect","timelyCorrectThreat","timelyCorrectBenign","staffCost","staffDrainCost","reserveHours","queries","availableCapacity","operatorRate","Lq","Wq","N","unsafe","lossCap"];
 const tuple=(...a)=>JSON.stringify(a),key=u=>tuple(u.phase,u.load,u.sla,u.stress,u.rep),gkey=(phase,load,sla,stress,policy)=>tuple(phase,load,sla,stress,policy);
 const records=new Map(),samples=new Map(),totals={policies:0,events:0,bookings:0},phaseTotals=Object.fromEntries(phases.map(p=>[p,{...totals}])),seeds=Object.fromEntries(phases.map(p=>[p,new Set()]));
 check(chunks.length===10&&groupArchives.length===2,"archive file count");
 for(const chunk of chunks){
  check(chunk.schema==="queue-p2-capacity-compact-1"&&chunk.sourceCommit===summary.sourceCommit&&phases.includes(chunk.phase)&&chunk.records.length===18*(chunk.to-chunk.from+1),"chunk header");
  check(tuple(...chunk.ids)===tuple(...ids)&&tuple(...chunk.fields)===tuple(...fields),"record axes");
  for(const r of chunk.records){
   const u=r.unit,k=key(u),expectedSeed=((202612101+Math.imul((u.phase==="pilot"?0:10000)+u.rep*32+1,0x9e3779b9))>>>0)||1;
   check(u.kind==="queueCapacityP2"&&u.phase===chunk.phase&&u.root===202612101&&loads.includes(u.load)&&slas.includes(u.sla)&&stresses.includes(u.stress)&&Number.isInteger(u.rep)&&u.rep>=chunk.from&&u.rep<=chunk.to&&u.rep<reps[u.phase]&&!records.has(k)&&r.seed===expectedSeed,"invalid or duplicate unit");
   check(Number.isInteger(r.N)&&r.N>0&&r.audit.policies===16&&r.audit.events===r.N*16&&Number.isInteger(r.audit.bookings)&&r.audit.bookings>=0,"cohort audit count");
   check(r.values.length===16&&r.values.every(a=>a.length===fields.length),"policy axis");
   const policies=new Map(ids.map((id,j)=>[id,Object.fromEntries(fields.map((f,i)=>[f,r.values[j][i]]))]));
   for(const [id,m] of policies){
    const roster=id.split("/")[0],hourly=roster==="A"?.6:roster==="AB"?1.5:2.3,task=roster.startsWith("ABR")?.24:.18;
    const cap=6+task+.7*.2+2+5*hourly+2*(.025+.035)+u.sla*hourly;
    close(m.lossCap,cap,"deterministic cap");check(m.N===r.N&&m.unsafe===0,"unsafe or cohort mismatch");
    for(const f of fields)check(m[f]===null||F(m[f]),"nonfinite metric");
    for(const f of ["coverage","failureAll","endFN","endFP","slaSuccess","timelyCorrect","timelyCorrectThreat","timelyCorrectBenign"])check(m[f]===null||(m[f]>=0&&m[f]<=1),"probability range");
    check(F(m.lossIncludingDrain)&&m.lossIncludingDrain>=0&&m.lossIncludingDrain<=cap+1e-8,"loss range");
    const g=gkey(u.phase,u.load,u.sla,u.stress,id);if(!samples.has(g))samples.set(g,[]);samples.get(g).push(m);
   }
   records.set(k,policies);seeds[u.phase].add(r.seed);
   for(const f of Object.keys(totals)){totals[f]+=r.audit[f];phaseTotals[u.phase][f]+=r.audit[f];}
  }
 }
 for(const phase of phases)for(const l of loads)for(const d of slas)for(const s of stresses)for(let rep=0;rep<reps[phase];rep++)check(records.has(tuple(phase,l,d,s,rep)),"missing planned unit");
 check(records.size===1368&&summary.units===1368&&seeds.pilot.size===12&&seeds.confirm.size===64&&[...seeds.pilot].every(x=>!seeds.confirm.has(x)),"plan or seed count");
 for(const f of Object.keys(totals)){check(summary.audit[f]===totals[f]&&summary.pilotAudit[f]===phaseTotals.pilot[f]&&summary.confirmAudit[f]===phaseTotals.confirm[f],"audit totals");}
 const K=1728,h=Math.sqrt(Math.log(K/.025)/(2*64));close(summary.protocol.h,h,"simultaneous margin");check(summary.protocol.gateFamily===K&&summary.protocol.frozen===true,"frozen family");
 const groups=new Map(),statusCounts={},domainCounts={};let metricChecks=0,gateChecks=0;
 for(const archive of groupArchives){
  const phase=archive.phase;check(archive.schema==="queue-p2-capacity-groups-compact-1"&&phases.includes(phase)&&archive.groups.length===288,"group header");
  check(tuple(...archive.metricFields)===tuple(...fields.slice(0,-3))&&tuple(...archive.statFields)===tuple("n","mean","sd","low","high"),"metric fields");
  check(tuple(...archive.gateFields)===tuple("metric","direction","limit","cap","n","observed","margin","bound","empirical","certified"),"gate fields");
  for(const g of archive.groups){
   const k=gkey(phase,g.load,g.sla,g.stress,g.policy),a=samples.get(k);check(a?.length===reps[phase]&&!groups.has(k)&&g.n===a.length&&g.complete,"group membership");
   const stat={};
   archive.metricFields.forEach((f,i)=>{const x=a.map(m=>m[f]).filter(F),mu=avg(x),sd=x.length>1?Math.sqrt(x.reduce((s,v)=>s+(v-mu)**2,0)/(x.length-1)):null,[n,m,z,low,high]=g.stats[i];check(n===x.length,"metric count");close(mu,m,"mean "+f);close(sd,z,"SD "+f);if(sd===null)check(low===null&&high===null,"undefined interval");else{check(F(low)&&F(high)&&low<=m+1e-12&&high>=m-1e-12,"interval order");close(m-low,high-m,"interval symmetry");}stat[f]={n,mean:mu};metricChecks++;});
   const gs=g.gates.map(row=>Object.fromEntries(archive.gateFields.map((f,i)=>[f,row[i]])));check(gs.length===6&&new Set(gs.map(z=>z.metric)).size===6,"gate family");
   for(const z of gs){
    const f=z.metric,cap=f==="lossIncludingDrain"?a[0].lossCap:1,min=minimum.has(f),x=a.map(m=>m[f]),known=x.every(v=>F(v)&&v>=0&&v<=cap+1e-8*Math.max(1,cap)),obs=known?avg(x):null,margin=known?(min?obs-limits[f]:limits[f]-obs):null,bound=known&&phase==="confirm"?(min?Math.max(0,obs-cap*h):Math.min(cap,obs+cap*h)):null;
    check(Object.hasOwn(limits,f)&&z.direction===(min?"min":"max")&&z.n===x.filter(F).length,"gate identity");
    close(z.limit,limits[f],"gate limit");close(z.cap,cap,"gate cap");close(z.observed,obs,"gate observation");close(z.margin,margin,"gate margin");close(z.bound,bound,"gate bound");
    check(z.empirical===(known?margin>=0:null)&&z.certified===(F(bound)?(min?bound>=limits[f]:bound<=limits[f]):null),"gate conclusion");gateChecks++;
   }
   const status=gs.some(z=>z.empirical===false)?"empirical_violation":gs.some(z=>z.empirical===null)?"unresolved":phase==="confirm"&&gs.every(z=>z.certified===true)?"simulation_bound":"empirical_pass";
   check(status===g.status,"group status");(statusCounts[phase]??={})[status]=(statusCounts[phase][status]??0)+1;
   groups.set(k,{status,stat});
  }
 }
 const domains=new Map(),pass=s=>s==="empirical_pass"||s==="simulation_bound";
 for(const phase of phases)for(const load of loads)for(const sla of slas)for(const id of ids){
  const a=stresses.map(s=>groups.get(gkey(phase,load,sla,s,id)));check(a.every(Boolean),"missing group");
  const status=a.some(g=>g.status==="empirical_violation")?"empirical_violation":a.some(g=>g.status==="unresolved")?"unresolved":a.every(g=>g.status==="simulation_bound")?"simulation_bound":"empirical_pass";
  const worst=Object.fromEntries(fields.slice(0,-3).map(f=>[f,a.every(g=>g.stat[f].n===reps[phase]&&F(g.stat[f].mean))?(minimum.has(f)?Math.min:Math.max)(...a.map(g=>g.stat[f].mean)):null]));
  domains.set(tuple(phase,load,sla,id),{status,worst});(domainCounts[phase]??={})[status]=(domainCounts[phase][status]??0)+1;
 }
 check(summary.groups===groups.size&&summary.domains.length===domains.size,"summary axes");
 for(const g of summary.domains){const z=domains.get(tuple(g.phase,g.load,g.sla,g.policy));check(z?.status===g.status,"domain status");for(const f of fields.slice(0,-3))close(g.worst[f],z.worst[f],"domain "+f);}
 const sameCounts=(a,b)=>phases.every(p=>[...new Set([...Object.keys(a[p]),...Object.keys(b[p])])].every(k=>a[p][k]===b[p][k]));
 check(sameCounts(statusCounts,summary.statusCounts)&&sameCounts(domainCounts,summary.domainCounts),"aggregate status counts");
 check(summary.decisions.length===9&&frozen.selected.length===9,"decision count");
 for(const d of summary.decisions){
  const pilot=ids.map(id=>({id,...domains.get(tuple("pilot",d.load,d.sla,id))})).filter(g=>g.status==="empirical_pass").sort((a,b)=>a.worst.lossIncludingDrain-b.worst.lossIncludingDrain||a.id.localeCompare(b.id));
  const selected=pilot[0]?.id??null,pre=frozen.selected.find(x=>x.load===d.load&&x.sla===d.sla);
  check(pre&&selected===pre.selected&&d.selected===selected&&d.pilotEligible===pilot.length,"pilot selection changed");
  const b=domains.get(tuple("confirm",d.load,d.sla,"AB/fixed-0.65"));check(b.status===d.baseline.status,"baseline status");
  for(const f of fields.slice(0,-3))close(d.baseline.worst[f],b.worst[f],"baseline metric");
  if(selected===null)check(d.confirmation===null,"retuned empty selection");else{const c=domains.get(tuple("confirm",d.load,d.sla,selected));check(c.status===d.confirmation.status,"selection status");for(const f of fields.slice(0,-3))close(c.worst[f],d.confirmation.worst[f],"selection metric");}
  check(ids.filter(id=>pass(domains.get(tuple("confirm",d.load,d.sla,id)).status)).length===d.confirmEligible,"confirm eligible");
 }
 const blockDifference=(a,b,f)=>Array.from({length:64},(_,rep)=>{const x=loads.flatMap(l=>slas.flatMap(d=>stresses.map(s=>{const p=records.get(tuple("confirm",l,d,s,rep)),v=p.get(a)[f],w=p.get(b)[f];return F(v)&&F(w)?v-w:null;})));return x.every(F)?avg(x):null;}).filter(F);
 check(summary.contrasts.length===6,"contrast count");
 for(const z of summary.contrasts){
  const ds=blockDifference(z.a,z.b,z.metric),mu=avg(ds),sd=Math.sqrt(ds.reduce((s,x)=>s+(x-mu)**2,0)/(ds.length-1)),half=Math.sqrt(2*Math.log(6/.025)/64),lower=Math.max(-1,mu-half);
  check(z.n===ds.length&&ds.length===64,"contrast N");close(z.mean,mu,"paired mean");close(z.sd,sd,"paired SD");close(z.hoeffdingLower,lower,"paired Hoeffding");check(z.strictPositive===(lower>0),"paired conclusion");
 }
 const exploratory=["staffCost","lossIncludingDrain"].map(metric=>({metric,mean:avg(blockDifference("ABR-reserve/deadline","ABR-permanent/deadline",metric)),scope:"post-hoc descriptive; no new confirmatory test"}));
 return {schema:"queue-p2-capacity-archive-audit-1",independentCompactArithmetic:true,units:records.size,groups:groups.size,domains:domains.size,metricChecks,gateChecks,contrasts:6,audit:totals,statusCounts,domainCounts,pilotSelectionUnchanged:true,seedOverlap:0,hoeffdingMargin:h,minNForIdealSla85:Math.ceil(Math.log(K/.025)/(2*.15**2)),exploratory,limits:"No independent event replay or Student quantile check; those remain in production/raw-reference CI."};
}
const root=path.resolve(process.argv[2]??"research/automatic-decisions"),read=f=>JSON.parse(fs.readFileSync(path.join(root,f),"utf8"));
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const chunks=[...Array.from({length:2},(_,i)=>["pilot",i*6,i*6+5]),...Array.from({length:8},(_,i)=>["confirm",i*8,i*8+7])].map(([p,a,b])=>read("capacity-p2/"+p+"-"+String(a).padStart(2,"0")+"-"+String(b).padStart(2,"0")+".json"));
 console.log(JSON.stringify(auditCapacityArchive(chunks,["pilot","confirm"].map(p=>read("capacity-p2/groups-"+p+".json")),read("E2_QUEUE_P2_CAPACITY_RESULTS.json"),read("E2_QUEUE_P2_CAPACITY_PILOT.json")),null,2));
}
