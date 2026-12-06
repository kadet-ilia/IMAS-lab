import fs from "node:fs";
import {researchUnit,summarizeResearchCampaign,CONTEXTS} from "./optimization-research-campaign.mjs";
const mode=process.argv[2]??"pilot",out=process.argv[3]??"optimization-research.json";
if(!["pilot","full"].includes(mode))throw Error("Usage: node tests/reference/run-optimization-research.mjs pilot|full [output.json]");
const indexes=mode==="pilot"?[0,5,10,15]:Array.from({length:CONTEXTS},(_,i)=>i),reps=mode==="pilot"?2:5,records=[];
for(const i of indexes)for(const phase of ["development","confirmation"])for(let rep=0;rep<reps;rep++)records.push(researchUnit(i,phase,rep,reps));
const result=summarizeResearchCampaign(records,indexes,reps);fs.writeFileSync(out,JSON.stringify(result,null,2));console.log(JSON.stringify({...result,records:undefined},null,2));
