import {extendedCoverageAudit} from "../../gui/src/automaticDecisions/mcExtendedAudit.js";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
// Usage: node ../tests/reference/e2-mc-acceptance.mjs output.json [config.json]
import fs from "node:fs";
import os from "node:os";
import {performance} from "node:perf_hooks";
import {MC_DEFAULTS,createMC} from "../../gui/src/automaticDecisions/monteCarlo.js";
import {acceptancePlan,runAcceptanceUnit,acceptanceProtocol} from "../../gui/src/automaticDecisions/mcAcceptance.js";
import {policyStudy,timedPolicyStudy,timedEstimatorStudy} from "../../gui/src/automaticDecisions/mcPolicyBenchmark.js";
const output=process.argv[2];if(!output)throw Error("Specify output JSON");
const raw=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3],"utf8")):{};
const config={...MC_DEFAULTS,groups:[2,2,2],m:500,samples:3000,mcTolerance:.01,...raw.config},options={reps:10,...raw.options};
const plan=acceptancePlan(config,options),records=[];
const environment={node:process.version,platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,logicalCPUs:os.cpus().length,totalMemory:os.totalmem(),clock:"node:perf_hooks performance.now",command:process.argv};
for(const u of plan.units){const cpu=process.cpuUsage(),r=runAcceptanceUnit(plan,u),delta=process.cpuUsage(cpu);r.resources.cpuUserUs=delta.user;r.resources.cpuSystemUs=delta.system;r.resources.rssAfterBytes=process.memoryUsage().rss;records.push(r);}
const protocol=acceptanceProtocol(plan,records,environment);
const scale=[];
for(const groups of [[2,2,2],[5,5,5],[9,7,5]])for(const samples of [1000,3000,10000])for(let rep=0;rep<3;rep++){
 const c={...config,groups,samples,exact:false,scenario:3,scenarioParameters:{},seed:((config.seed+rep+1)>>>0)||1,mcSeed:((config.mcSeed+rep+100)>>>0)||2};
 if(c.seed===c.mcSeed)c.mcSeed=c.mcSeed===4294967295?1:c.mcSeed+1;
 const cpu=process.cpuUsage(),mem=process.memoryUsage(),start=performance.now(),run=createMC(c),setupMs=performance.now()-start,t=performance.now();run.advance(samples);const simMs=performance.now()-t,r=run.result(),delta=process.cpuUsage(cpu);
 scale.push({groups,samples,rep,seed:c.seed,mcSeed:c.mcSeed,setupMs,simMs,cpuUserUs:delta.user,cpuSystemUs:delta.system,rssBefore:mem.rss,rssAfter:process.memoryUsage().rss,processPeakRSSKiB:process.resourceUsage().maxRSS,space:groups.reduce((p,n)=>p*(n+1)*(n+2)/2,1),jsonBytes:Buffer.byteLength(JSON.stringify(r))});
}
protocol.scale={rows:scale,scope:"Sequential process; RSS snapshots and cumulative process peak, not per-run peak allocation; exact enumeration off"};
protocol.policy=policyStudy(config,raw.policy??{});
protocol.timedPolicies=timedPolicyStudy(config,raw.timing??{});
protocol.timedEstimators=timedEstimatorStudy(config,raw.timing??{});
protocol.extendedCoverage=extendedCoverageAudit({...EXTRA_DEFAULTS,groups:[2,2,2],m:500,mcN:1000,mcBatch:1000,mcTolerance:0,workParticles:4,workPilotBlocks:8,mrPilot:200,mrGrid:2,seed:config.seed,...raw.extended},raw.extendedReps??10);
fs.writeFileSync(output,JSON.stringify(protocol,null,2));
console.log(JSON.stringify({output,units:records.length,structural:protocol.summary.structuralPass,scaleRuns:scale.length,environment},null,2));
if(!protocol.summary.structuralPass)process.exitCode=1;
