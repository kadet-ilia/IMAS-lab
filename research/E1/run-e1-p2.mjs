import {writeFileSync} from "node:fs";
import {runScientificCampaign} from "../../gui/src/trustScientificCampaign.js";
const output=process.argv[2]||"e1-p2-campaign-results.json";
const runs=process.argv[3]===undefined?8:Number(process.argv[3]);
const report=runScientificCampaign({runs});
writeFileSync(output,JSON.stringify(report)+"\n","utf8");
console.log(JSON.stringify({output,runs:report.rows.length,version:report.modelVersion},null,2));
