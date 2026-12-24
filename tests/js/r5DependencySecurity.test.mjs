import test from "node:test";
import assert from "node:assert/strict";
import {validateAudit,checkCandidate,productionGraph} from "../../tests/reference/r5-dependency-security.mjs";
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

test("production reachability excludes stale dev flags, includes nested and shared packages",()=>{
 const a=lock(),p=a.packages;
 p["node_modules/react"].dependencies={shared:"1",nested:"1"};
 p["node_modules/react/node_modules/nested"]={version:"1.0.0",dependencies:{shared:"1"},integrity:"sha512-n",resolved:"https://registry.npmjs.org/nested/n"};
 p["node_modules/shared"]={version:"1.0.0",integrity:"sha512-s",resolved:"https://registry.npmjs.org/shared/s"};
 p["node_modules/vite"].dependencies={shared:"1",debug:"1"};
 p["node_modules/debug"]={version:"1.0.0",integrity:"sha512-d",resolved:"https://registry.npmjs.org/debug/d"};
 const b=structuredClone(a);b.packages["node_modules/debug"].dev=true;
 assert.equal(checkCandidate(a,b,{},{}).length,1);
 assert.deepEqual(Object.keys(productionGraph(a)).sort(),["node_modules/react","node_modules/react/node_modules/nested","node_modules/shared"]);
 b.packages["node_modules/shared"].version="1.0.1";assert.throws(()=>checkCandidate(a,b,{},{}),/Production/);
});
test("production reachability follows installed optional and peer edges, rejects missing required edges",()=>{
 const a=lock(),p=a.packages;
 p["node_modules/react"].optionalDependencies={optional:"1",missing:"1"};
 p["node_modules/react"].peerDependencies={peer:"1",absent:"1"};
 p["node_modules/react"].peerDependenciesMeta={absent:{optional:true}};
 for(const n of ["optional","peer"])p["node_modules/"+n]={version:"1.0.0",dev:true,integrity:"sha512-"+n,resolved:"https://registry.npmjs.org/"+n+"/a"};
 assert.deepEqual(Object.keys(productionGraph(a)).sort(),["node_modules/optional","node_modules/peer","node_modules/react"]);
 const b=structuredClone(a);delete b.packages["node_modules/optional"];assert.throws(()=>checkCandidate(a,b,{},{}),/Production/);
 delete p["node_modules/peer"];assert.throws(()=>productionGraph(a),/Unresolved/);
});
test("production reachability rejects unsupported links and detects shadowing",()=>{
 const a=lock(),p=a.packages;
 p["node_modules/react"].dependencies={shared:"1"};
 p["node_modules/shared"]={version:"1.0.0",integrity:"sha512-a",resolved:"https://registry.npmjs.org/shared/a"};
 const b=structuredClone(a);b.packages["node_modules/react/node_modules/shared"]={...p["node_modules/shared"]};
 assert.throws(()=>checkCandidate(a,b,{},{}),/Production/);
 p["node_modules/shared"].link=true;assert.throws(()=>productionGraph(a),/Unsupported/);
});
