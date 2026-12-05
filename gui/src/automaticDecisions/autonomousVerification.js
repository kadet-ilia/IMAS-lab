import {generateSyntheticDataset,loadBundledFixture} from "./autonomousData.js";
import {listCompletedBatches,readCompletedBatch} from "./extendedStorage.js";
import {digest} from "./storage.js";
export async function runAutonomousVerification({fixture=loadBundledFixture,list=listCompletedBatches,read=readCompletedBatch}={}){
 const checks=[];
 async function check(id,fn){try{checks.push({id,status:"passed",detail:await fn()});}catch(e){checks.push({id,status:"failed",detail:e.message||String(e)});}}
 await check("article-fixture",async()=>{const a=await fixture();return "SHA-256: "+a.hash;});
 await check("synthetic-replay",async()=>{const c={seed:20261126,trainFraction:.6,calibrationMode:"complete"},a=generateSyntheticDataset(c),b=generateSyntheticDataset(c);const h=await digest(JSON.stringify(a));if(h!==await digest(JSON.stringify(b))||!a.synthetic||a.rows.length!==1000||a.rows.slice(0,600).some(r=>r.agents.flat().includes(null)))throw Error("Нарушена воспроизводимость или разделение");return "1000 наблюдений, хеш "+h;});
 let catalog;
 await check("internal-catalog",async()=>{catalog=await list();return "Зарегистрировано серий: "+catalog.length;});
 if(catalog?.length)await check("latest-completed-batch",async()=>{const a=await read(catalog[0].key);if(!a.complete||a.records.length!==a.plan.length)throw Error("Неполная серия");return a.key+"; "+a.records.length+" единиц";});
 else checks.push({id:"latest-completed-batch",status:"not_run",detail:"Нет доступной завершённой серии"});
 return {schema:"e2-r2-runtime-verification-v1",checks,scientificAcceptance:false,operationalApproval:false,scope:"Только локальная целостность и воспроизводимость; не независимый CI или научная приёмка"};
}
