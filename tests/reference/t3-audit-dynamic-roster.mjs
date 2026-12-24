import {readFileSync} from "node:fs";
import {auditDynamicRosterT3} from "../../gui/src/trustT3/dynamicRosterAudit.js";
if(!process.argv[2])throw Error("usage: node tests/reference/t3-audit-dynamic-roster.mjs archive.json [beta]");
const b=readFileSync(process.argv[2]),s=b[0]===255&&b[1]===254?b.toString("utf16le"):b.toString("utf8");
console.log(JSON.stringify(auditDynamicRosterT3(JSON.parse(s.replace(/^\uFEFF/,"")),{beta:Number(process.argv[3]??.1)}),null,2));
