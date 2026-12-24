// Frozen 128 distinct joint laws, exact rational interaction.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {BASE,seedFor,spaceSize} from "../../gui/src/automaticDecisions/extendedModel.js";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {JI_DEFAULTS,jointInteractionStudy} from "../../gui/src/automaticDecisions/jointInteraction.js";
export function config(i,control=false){
 const seed=seedFor(20261269,(control?90000:0)+i),r=random(seed),groups=i%2?[1,2]:[2,2];
 let c={...BASE,...JI_DEFAULTS,seed,reps:1,groups,u:[groups.map(()=>.08+.25*r()),groups.map(()=>.65+.30*r())],rho:groups.map(()=>.03+.7*r()),prior:.15+.7*r(),drop:.05+.55*r(),b:3+4*r(),f:1+2*r(),d:.1,c:.5+1.5*r(),jiDepth:7};
 if(control){
  c={...c,groups:[1],u:[[0],[1]],rho:[0],prior:.5,b:1,f:1,d:0,c:.5,jiDepth:6};
  const a=[[0,1,0],[0,0,1]],b=[[0,0,1],[0,1,0]],u=[[1,0,0],[1,0,0]];
  c.jiCorners=[ [a,a,a,a],[a,b,b,a],[a,a,a,b],[u,u,u,u] ][i];
 }else if(i>=64){
  const K=spaceSize(c);c.jiCorners=Array.from({length:4},()=>Array.from({length:2},()=>Array.from({length:K},()=>1+Math.floor(100*r()))));
 }
 return c;
}
export function runConfig(i,control=false){
 const r=jointInteractionStudy(config(i,control));
 if(r.summary.some(v=>Math.abs(v.positive+v.negative+v.zero+v.unresolved-1)>1e-10))throw Error("Area not normalized");
 if(control&&[0,3].includes(i)&&r.summary.some(v=>v.sign!=="zero"||v.unresolved!==0))throw Error("Constant law");
 return {i,control,result:r};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [out="e2-joint-interaction",aa="0",bb="128",mode="campaign"]=process.argv.slice(2),a=+aa,b=+bb,control=mode==="controls";
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>(control?4:128))throw Error("Invalid range");
 fs.mkdirSync(out,{recursive:true});const rows=[];
 for(let i=a;i<b;i++){const z=runConfig(i,control);fs.writeFileSync(path.join(out,"run-"+i+".json"),JSON.stringify(z));rows.push(z.result.summary);console.log("JOINT_INTERACTION_CONFIG "+i);}
 const summary={configurations:rows.length,methods:rows[0].map((v,j)=>({policy:v.policy,metric:v.metric,positive:rows.filter(r=>r[j].sign==="positive").length,negative:rows.filter(r=>r[j].sign==="negative").length,zero:rows.filter(r=>r[j].sign==="zero").length,meanUnresolved:rows.reduce((s,r)=>s+r[j].unresolved,0)/rows.length}))};
 fs.writeFileSync(path.join(out,"summary.json"),JSON.stringify(summary,null,2));console.log("JOINT_INTERACTION_SUMMARY "+JSON.stringify(summary));
}
