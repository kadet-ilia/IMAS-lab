import fs from "node:fs";
import {BASE} from "../../gui/src/automaticDecisions/extendedModel.js";
import {equalWorkStudy} from "../../gui/src/automaticDecisions/equalWorkMC.js";
import {multiRareStudy} from "../../gui/src/automaticDecisions/multiRareMC.js";
import {normalizeMCRow} from "../../gui/src/automaticDecisions/mcResults.js";
import {equalBudgetAudit,plannedPairs,reportData,csvTable,publicationSvg} from "../../gui/src/automaticDecisions/a1P2.js";
const c={...BASE,groups:[2,2],u:[[.1,.2],[.8,.9]],rho:[.2,.3],family:"l1",stress:"none",eta:0,reps:2,m:100,mcN:1000,mcBatch:1000,mcAlpha:.05,mcTolerance:0,mcProposal:.5,mcImportance:true,mcExact:true,rareDefensive:.25,workParticles:4,workPilotBlocks:8,workTarget:"joint",mrPilot:200,mrGrid:2,mrTilt:1,mrDefensive:.2,mrAudit:true};
const variants=[];
for(const [variant,run] of [["equalWork",equalWorkStudy],["multiRare",multiRareStudy]]){
 const records=[0,1].map(rep=>run(c,rep)),rows=records.flatMap(r=>r.summary.map(v=>normalizeMCRow(v,c.prior,variant)));
 const audits=Object.fromEntries(["coverage","loss","miss","false","fn","fp"].map(k=>[k,equalBudgetAudit(c,variant,rows,k,true)]));
 const report=reportData({kind:"mc",config:c,scope:{variant,metric:"loss"},complete:true,rows,budget:audits.loss,metric:"loss"});
 variants.push({variant,records,rows,audits,report,csv:csvTable(report.rows),svg:publicationSvg(report)});
}
const designs=[.05,.1,.2].map(effect=>plannedPairs({alpha:.05,family:32,power:.8,effect,lossMax:6,actual:30,precision:.05}));
fs.writeFileSync(process.argv[2]??"a1-p2-reference.json",JSON.stringify({config:c,variants,designs}));
