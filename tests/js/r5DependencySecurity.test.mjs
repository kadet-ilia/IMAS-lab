import test from "node:test";
import assert from "node:assert/strict";
import {validateAudit,checkCandidate} from "../../gui/scripts/r5-dependency-security.mjs";
const report=(v={})=>({auditReportVersion:2,vulnerabilities:v,metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:Object.keys(v).length,critical:0,total:Object.keys(v).length}}});
const vulnerability={name:"vite",severity:"high",via:[{source:1}],nodes:["node_modules/vite"]};
test("dependency audit accepts real zero and preserves advisory counts",()=>{
 assert.equal(validateAudit(report(),0).total,0);
 assert.equal(validateAudit(report({vite:vulnerability}),1).advisories,1);
});
test("dependency audit refuses malformed reports, forged counters and mismatched exit codes",()=>{
 for(const [r,c] of [[{},0],[{...report(),error:{code:"E500"}},0],[report({vite:vulnerability}),0],[report(),1],[report({vite:{...vulnerability,severity:"unknown"}}),1]])assert.throws(()=>validateAudit(r,c));
});
const lock=()=>({lockfileVersion:3,packages:{"":{dependencies:{react:"^19"},devDependencies:{vite:"^7"}}, "node_modules/react":{version:"19.1.0",integrity:"sha512-a",resolved:"https://registry.npmjs.org/react/a"}, "node_modules/vite":{version:"7.3.6",dev:true,integrity:"sha512-b",resolved:"https://registry.npmjs.org/vite/b"}}});
test("candidate allows same-major development patch and rejects production or manifest changes",()=>{
 const a=lock(),b=structuredClone(a);b.packages["node_modules/vite"].version="7.3.7";
 assert.equal(checkCandidate(a,b,{},{}).length,1);
 b.packages["node_modules/react"].version="19.1.1";assert.throws(()=>checkCandidate(a,b,{},{}),/Production/);
 assert.throws(()=>checkCandidate(a,a,{}, {changed:true}),/manifest/);
});
test("candidate refuses major updates and missing integrity",()=>{
 const a=lock(),b=structuredClone(a);b.packages["node_modules/vite"].version="8.0.0";assert.throws(()=>checkCandidate(a,b,{},{}),/Major/);
 b.packages["node_modules/vite"].version="7.3.7";delete b.packages["node_modules/vite"].integrity;assert.throws(()=>checkCandidate(a,b,{},{}),/Unverified/);
});
