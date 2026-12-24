import {readFileSync} from "node:fs";
import {auditHybridRosterT3} from "../../gui/src/trustT3/rosterStudyAudit.js";
if(!process.argv[2])throw Error("usage: node tests/reference/t3-audit-hybrid-roster.mjs archive.json [beta]");
const b=readFileSync(process.argv[2]);const source=b[0]===255&&b[1]===254?b.toString("utf16le"):b.toString("utf8");
console.log(JSON.stringify(auditHybridRosterT3(JSON.parse(source.replace(/^\uFEFF/,"")),{beta:Number(process.argv[3]??.1)}),null,2));
