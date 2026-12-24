// R5.1 P1 dependency evidence. No automatic force-fix or publication.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
const GUI=fileURLToPath(new URL("../../gui/",import.meta.url));
const ROOT=path.resolve(GUI,"..");
const TARGETS=["vite","browserslist","baseline-browser-mapping","nanoid","postcss","source-map-js"];
const SEVERITIES=["info","low","moderate","high","critical"];
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const isObject=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export function validateAudit(report,code){
 if(!isObject(report)||report.auditReportVersion!==2||report.error||!isObject(report.vulnerabilities)||!isObject(report.metadata?.vulnerabilities))throw Error("Invalid npm audit response");
 const actual=Object.fromEntries(SEVERITIES.map(k=>[k,0]));
 for(const [name,v] of Object.entries(report.vulnerabilities)){
  if(!isObject(v)||v.name!==name||!SEVERITIES.includes(v.severity)||!Array.isArray(v.via)||!Array.isArray(v.nodes)||!v.nodes.length)throw Error("Malformed vulnerability: "+name);
  actual[v.severity]++;
 }
 const total=Object.values(actual).reduce((a,b)=>a+b,0);
 for(const k of SEVERITIES)if(report.metadata.vulnerabilities[k]!==actual[k])throw Error("Audit severity count mismatch: "+k);
 if(report.metadata.vulnerabilities.total!==total||code!==(total?1:0))throw Error("Audit total / exit code mismatch");
 return {...actual,total,advisories:Object.values(report.vulnerabilities).reduce((n,v)=>n+v.via.filter(isObject).length,0),packages:Object.keys(report.vulnerabilities).sort()};
}
// Lockfile v3 describes package locations. Follow Node's ancestor lookup,
// not the cached dev flag, which npm can normalize without changing a graph.
// Optional dependencies and optional peers are included when present; missing
// required dependencies, unsupported links and malformed paths fail closed.
export function productionGraph(lock){
 const p=lock?.packages;
 if(lock?.lockfileVersion!==3||!isObject(p)||!isObject(p[""]))throw Error("Unsupported lockfile graph");
 const graph={},seen=new Set(),pending=[""];
 const resolve=(from,name)=>{
  if(!/^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+$/i.test(name)||name.split("/").some(v=>v==="."||v===".."))throw Error("Invalid dependency name: "+name);
  let loc=from;
  for(;;){
   const key=(loc?loc+"/":"")+"node_modules/"+name;
   if(Object.hasOwn(p,key))return key;
   if(!loc)return null;
   const i=loc.lastIndexOf("/node_modules/");loc=i<0?"":loc.slice(0,i);
  }
 };
 while(pending.length){
  const k=pending.pop();if(seen.has(k))continue;seen.add(k);
  const v=p[k];if(!isObject(v)||v.link||k&&typeof v.version!=="string")throw Error("Unsupported production lock entry: "+k);
  if(k)graph[k]=v;
  const deps=v.dependencies??{},optional=v.optionalDependencies??{},peers=v.peerDependencies??{};
  if(![deps,optional,peers].every(isObject))throw Error("Malformed dependency map: "+k);
  for(const name of new Set([...Object.keys(deps),...Object.keys(optional),...Object.keys(peers)])){
   // Peer lookup starts at the containing node_modules, not the package's
   // own nested node_modules. Root peers use root lookup.
   const isPeer=Object.hasOwn(peers,name)&&!Object.hasOwn(deps,name)&&!Object.hasOwn(optional,name);
   const i=k.lastIndexOf("/node_modules/");
   const from=isPeer?(i<0?"":k.slice(0,i)):k;
   const next=resolve(from,name);
   if(next)pending.push(next);
   else if(!Object.hasOwn(optional,name)&&!(isPeer&&v.peerDependenciesMeta?.[name]?.optional===true))throw Error("Unresolved production dependency: "+k+" -> "+name);
  }
 }
 return graph;
}
export function checkCandidate(before,after,manifestBefore,manifestAfter){
 assert.deepEqual(manifestAfter,manifestBefore,"Direct manifest changed");
 assert.equal(before.lockfileVersion,after.lockfileVersion,"Lockfile format changed");
 assert.deepEqual(after.packages[""],before.packages[""],"Root dependency contract changed");
 const a=before.packages,b=after.packages;
 assert.deepEqual(productionGraph(after),productionGraph(before),"Production dependency graph changed");
 const changed=[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>k&&JSON.stringify(a[k])!==JSON.stringify(b[k]));
 for(const k of changed){
  if(a[k]&&b[k])assert.equal(a[k].version.split(".")[0],b[k].version.split(".")[0],"Major version changed: "+k);
  if(b[k]&&(!b[k].integrity||!b[k].resolved?.startsWith("https://registry.npmjs.org/")))throw Error("Unverified new lock entry: "+k);
 }
 return changed.map(k=>({path:k,before:a[k]?.version??null,after:b[k]?.version??null}));
}
function git(args,allow=false){
 const r=spawnSync("git",args,{cwd:ROOT,encoding:"utf8",maxBuffer:32*1024*1024});
 if(r.error||!allow&&r.status!==0)throw Error("git failed: "+args.join(" ")+" "+(r.error??r.stderr));
 return r;
}
function npm(args){
 const cli=process.env.npm_execpath;
 if(!cli||!fs.existsSync(cli))throw Error("Run this script through npm run, not direct node.");
 const r=spawnSync(process.execPath,[cli,...args],{cwd:GUI,encoding:"utf8",maxBuffer:32*1024*1024,timeout:180000});
 if(r.error||r.signal||r.status===null)throw Error("npm failed: "+(r.error??r.signal));
 return r;
}
function main(){
 const [mode,outArg]=process.argv.slice(2);
 if(!["audit","candidate"].includes(mode)||!outArg)throw Error("Usage: npm run r5:security -- audit|candidate ABSOLUTE_REPORT_DIRECTORY");
 const out=path.resolve(outArg);
 if(fs.existsSync(out))throw Error("Report directory must not exist: "+out);
 fs.mkdirSync(out,{recursive:true});
 const lock=path.join(GUI,"package-lock.json"),manifest=path.join(GUI,"package.json");
 const original=fs.readFileSync(lock),originalManifest=fs.readFileSync(manifest);
 const result={schema:"imas-r5-dependency-security-v1",commit:git(["rev-parse","HEAD"]).stdout.trim(),mode,started:new Date().toISOString(),node:process.version,npm:npm(["--version"]).stdout.trim(),originalLockSha256:sha(original),candidateChanges:[],audits:{},securityPassed:false,releaseApproved:false};
 try{
  if(git(["status","--porcelain=v1","--untracked-files=no"]).stdout.trim())throw Error("Tracked checkout must be clean");
  if(mode==="candidate"){
   if(git(["symbolic-ref","-q","HEAD"],true).status!==1)throw Error("Candidate updates require detached HEAD in an isolated checkout");
   const update=npm(["update","--package-lock-only","--ignore-scripts","--prefer-online","--no-audit","--no-fund",...TARGETS]);
   fs.writeFileSync(path.join(out,"npm-update.log"),update.stdout+"\n"+update.stderr);
   if(update.status!==0)throw Error("Targeted npm update failed");
   const inspect=()=>{
    // Preserve rejected candidates for diagnosis, never mark them eligible.
    fs.copyFileSync(lock,path.join(out,"package-lock.unreviewed.json"));
    return checkCandidate(JSON.parse(original),JSON.parse(fs.readFileSync(lock)),JSON.parse(originalManifest),JSON.parse(fs.readFileSync(manifest)));
   };
   result.candidateChanges=inspect();
   // npm update sometimes changes only cached dev flags. If none of the six
   // target versions changed, try npm's compatible advisory resolver once.
   // No --force, no lifecycle scripts; the same production gate applies.
   if(!result.candidateChanges.some(v=>TARGETS.some(n=>v.path.endsWith("node_modules/"+n))&&v.before!==v.after)){
    const fix=npm(["audit","fix","--package-lock-only","--ignore-scripts","--prefer-online","--no-fund","--audit-level=low"]);
    fs.writeFileSync(path.join(out,"npm-compatible-fix.log"),fix.stdout+"\n"+fix.stderr);
    result.compatibleFixExitCode=fix.status;
    result.candidateChanges=inspect();
    if(![0,1].includes(fix.status))throw Error("Compatible audit fix failed");
   }
   result.productionPackages=Object.keys(productionGraph(JSON.parse(fs.readFileSync(lock)))).length;
   const paths=git(["diff","--name-only","HEAD"]).stdout.trim().split(/\r?\n/).filter(Boolean);
   if(paths.some(p=>p!=="gui/package-lock.json"))throw Error("Candidate modified unexpected tracked files: "+paths.join(", "));
   fs.writeFileSync(path.join(out,"dependency-candidate.patch"),git(["diff","--binary","HEAD","--","gui/package-lock.json"]).stdout);
   fs.copyFileSync(lock,path.join(out,"package-lock.candidate.json"));
  }
  result.lockSha256=sha(fs.readFileSync(lock));
  for(const scope of ["production","full"]){
   const r=npm(["audit","--json","--audit-level=low",...(scope==="production"?["--omit=dev"]:[])]);
   const file=path.join(out,"npm-audit-"+scope+".json");
   fs.writeFileSync(file,r.stdout);
   fs.writeFileSync(path.join(out,"npm-audit-"+scope+".stderr.log"),r.stderr);
   const report=JSON.parse(r.stdout);
   result.audits[scope]={...validateAudit(report,r.status),exitCode:r.status,sha256:sha(fs.readFileSync(file))};
  }
  if(sha(fs.readFileSync(lock))!==result.lockSha256)throw Error("Lockfile changed during audit");
  result.securityPassed=result.audits.production.total===0&&result.audits.full.total===0;
  if(!result.securityPassed)throw Error("Unresolved dependency advisories; release blocked");
 }catch(e){result.error=String(e.message??e);process.exitCode=1;}
 finally{
  result.finished=new Date().toISOString();
  fs.writeFileSync(path.join(out,"security-evidence.json"),JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result));
 }
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main();
