// Frozen design: CLI output start end [reps] [full|compact].
// All hypotheses and outcomes are retained, including zero/negative effects.
import fs from "node:fs";
import {DESIGN,DESIGN_ID,REPS,config} from "./e2-dynamics-p2-design.mjs";
import {dynamicsP2Plan,evaluateDynamicsP2,scientificProtocol} from "../../gui/src/automaticDecisions/dynamicsP2.js";
import {buildDynamics} from "../../gui/src/automaticDecisions/dynamicsResults.js";
const [output="dynamics-p2.jsonl",a="0",b="1",rr=String(REPS),detail="full"]=process.argv.slice(2);
const start=Number(a),end=Number(b),reps=Number(rr);
if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>DESIGN.length||end<=start||!Number.isInteger(reps)||reps<1||reps>REPS||!["full","compact"].includes(detail)||fs.existsSync(output))throw Error("Invalid campaign bounds or existing output");
for(let i=start;i<end;i++){
 const c=config(i,reps),plan=dynamicsP2Plan(c),records=plan.map(u=>evaluateDynamicsP2(c,u)),d=buildDynamics(c,records,plan),protocol=scientificProtocol(records,plan,.05,d);
 if(!protocol.integrity)throw Error("Ledger mismatch: "+i);
 const data={design:DESIGN_ID,i,config:c,plan,protocol,ledgerChecks:d.ledgerChecks,recoveries:d.recoveries,records:detail==="full"?records:records.map(({events,trace,updates,...r})=>r),detail,scientificAcceptance:false,operationalApproval:false};
 fs.appendFileSync(output,JSON.stringify(data)+"\n",{flag:"a"});
 console.log(JSON.stringify({i,units:plan.length,integrity:protocol.integrity}));
}
