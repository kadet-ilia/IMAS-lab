import fs from "node:fs";
import {CAMPAIGN_SCHEMA,CONFIGS,FULL_REPS,PILOT_REPS,PILOT,campaignUnit,compactUnit} from "./optimization-p2-campaign.mjs";
const args=process.argv.slice(2),mode=args[0]??"pilot",start=Number(args[1]??0),end=Number(args[2]??(mode==="pilot"?PILOT.length:CONFIGS)),prefix=args[3]??"e2-optimization-p2";
if(!["pilot","full"].includes(mode)||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>(mode==="pilot"?PILOT.length:CONFIGS))throw Error("Usage: node ... pilot|full start end prefix");
const indexes=(mode==="pilot"?PILOT:Array.from({length:CONFIGS},(_,i)=>i)).slice(start,end),reps=mode==="pilot"?PILOT_REPS:FULL_REPS,fd=fs.openSync(prefix+".ndjson","w"),summary=[];
try{for(const index of indexes)for(let rep=0;rep<reps;rep++){const row=campaignUnit(index,rep,reps);fs.writeSync(fd,JSON.stringify(row)+"\n");summary.push(compactUnit(row));}}finally{fs.closeSync(fd);}
fs.writeFileSync(prefix+"-summary.json",JSON.stringify({schema:CAMPAIGN_SCHEMA,mode,indexes,reps,units:summary},null,2));
console.log(JSON.stringify({mode,indexes,reps,units:summary.length,algorithms:summary.reduce((s,v)=>s+v.algorithms.length,0)}));
