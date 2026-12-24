import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {auditComparison,auditScale,auditContextValidation} from "../../gui/src/trustT3/evidenceAudit.js";
const [comparison,scale,context]=process.argv.slice(2);
if(!comparison||!scale)throw Error("usage: node tests/reference/t3-audit.mjs comparison.json scale.json [context.json]");
const read=path=>{const bytes=readFileSync(path);return {sha256:createHash("sha256").update(bytes).digest("hex"),data:JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/,""))};};
const a=read(comparison),b=read(scale),c=context?read(context):null;
console.log(JSON.stringify({comparisonSha256:a.sha256,scaleSha256:b.sha256,comparison:auditComparison(a.data),scale:auditScale(b.data),...(c?{contextSha256:c.sha256,context:auditContextValidation(c.data)}:{})},null,2));
