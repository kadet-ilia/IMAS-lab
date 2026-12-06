// Usage: node ... config.json frozen-policy.json holdout.json report.json
import fs from "node:fs";
import {createHash} from "node:crypto";
import {externalAudit} from "../../gui/src/automaticDecisions/robustnessResearchP2.js";
const [configFile,policyFile,holdoutFile,out]=process.argv.slice(2);
if(!configFile||!policyFile||!holdoutFile||!out)throw Error("config.json frozen-policy.json holdout.json report.json required");
const raw=fs.readFileSync(policyFile),digest=createHash("sha256").update(raw).digest("hex"),policy=JSON.parse(raw),holdout=JSON.parse(fs.readFileSync(holdoutFile,"utf8")),config=JSON.parse(fs.readFileSync(configFile,"utf8"));
if(holdout.policySha256!==digest)throw Error("Frozen policy hash mismatch");
const r=externalAudit(config,{...holdout,actions:policy.actions,trainingIds:policy.trainingIds});
fs.writeFileSync(out,JSON.stringify({...r,policySha256:digest,holdoutSha256:createHash("sha256").update(fs.readFileSync(holdoutFile)).digest("hex")},null,2));
