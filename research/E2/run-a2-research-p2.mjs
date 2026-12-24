import fs from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {campaignPlan,runCampaign} from "../../gui/src/automaticDecisions/sensitivityCampaign.js";
const output=process.argv[2]??"e2-a2-research-p2.json",frozen=campaignPlan(process.argv.includes("--pilot")),sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
fs.writeFileSync(output+".plan.json",JSON.stringify({sha,hash:hash(frozen),canonical:JSON.stringify(frozen),frozen},null,2));
const evidence=runCampaign(frozen,id=>console.log("A2 P2 completed",id));
fs.writeFileSync(output,JSON.stringify({...evidence,sha,planHash:hash(frozen),runtime:process.version}));
console.log("A2 P2 synthetic research artifact",output,"SHA",sha);
