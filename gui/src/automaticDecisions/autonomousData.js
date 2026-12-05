// R2: only internally generated observations and the pinned publication fixture.
import {exampleDataset,partialExampleDataset,parseDataset} from "./dataValidation.js";
import {externalExample,parseDataImport,evaluateImportedDataset} from "./externalValidation.js";
import {digest,parseTrustedFixture} from "./storage.js";
import {seedFor} from "./extendedModel.js";
export const SYNTHETIC_VERSION="e2-r2-synthetic-1";
export function syntheticDescription(kind,calibrationMode,N=1000){
 if(kind==="selective")return "Синтетический контроль · 1000 строк";
 if(kind==="individual")return "Синтетический одноагентный эталон · 300 строк";
 return (calibrationMode==="complete"?"Синтетический демонстрационный набор":"Синтетический пример неполной калибровки")+" · "+N+" строк";
}
export function generateSyntheticDataset(config,{kind="observations",N=1000}={}){
 if(!["observations","selective","individual"].includes(kind))throw Error("Неизвестный внутренний сценарий");
 if(kind==="observations"&&(!Number.isInteger(N)||N<20||N>50000))throw Error("Объём синтетического набора: 20–50 000");
 const seed=config.seed,fraction=config.trainFraction??.6;
 if(!Number.isInteger(seed)||seed<1||seed>4294967295||!Number.isFinite(fraction)||fraction<.1||fraction>.9)throw Error("Некорректное зерно или разделение");
 if(kind==="selective")return parseDataImport(externalExample());
 if(kind==="individual")return parseDataset({schema:"imas-e2-observations-v1",groups:[1],synthetic:true,source:"Синтетический одноагентный эталон",rows:Array.from({length:300},(_,i)=>({time:i,x:i%2,agents:[[i%5===0?null:i%2]]}))});
 const cut=Math.floor(N*fraction),trainSeed=seedFor(seed,271001),testSeed=seedFor(seed,271002);
 const train=config.calibrationMode==="complete"?exampleDataset(cut,trainSeed,1):partialExampleDataset(cut,trainSeed,1);
 const test=exampleDataset(N-cut,testSeed,0);
 return parseDataset({...train,rows:[...train.rows,...test.rows].map((r,i)=>({...r,time:i}))});
}
export async function runSyntheticData(config,options={}){
 const dataset=generateSyntheticDataset(config,options),dataHash=await digest(JSON.stringify(dataset));
 const effective=options.kind==="selective"?{...config,seed:20261126,calibrationMode:"complete",discoverGroups:false,iidTest:false,trainFraction:.6}:config;
 const result=evaluateImportedDataset(dataset,effective);
 if(result.synthetic!==true)throw Error("Источник не является синтетическим");
 return {dataHash,result:{...result,...(options.kind==="selective"?{warning:"Внутренний синтетический контроль селективной разметки. Границы относятся к конечной тестовой когорте, не являются доверительными интервалами или эксплуатационным сертификатом."}:{}),sourceScope:"internal-synthetic",generator:{version:SYNTHETIC_VERSION,kind:options.kind??"observations",seed:options.kind==="selective"?20261126:options.kind==="individual"?null:config.seed,rows:dataset.rows.length,trainFraction:options.kind==="selective"?.6:config.trainFraction??.6,streams:(options.kind??"observations")==="observations"?{calibration:seedFor(config.seed,271001),test:seedFor(config.seed,271002)}:null},scientificAcceptance:false,operationalApproval:false}};
}
export async function loadBundledFixture(fetcher=globalThis.fetch,base=import.meta.env?.BASE_URL??"/"){
 const [response,manifest]=await Promise.all([fetcher(base+"e2-fixtures.json",{cache:"no-cache"}),fetcher(base+"e2-fixtures.sha256",{cache:"no-cache"})]);
 if(!response.ok||!manifest.ok)throw Error("Эталонные ресурсы не опубликованы. Требуется полная сборка стенда.");
 const raw=await response.text();
 if((response.headers.get("content-type")||"").includes("text/html")||raw.trimStart().startsWith("<"))throw Error("Вместо эталонного JSON получен HTML.");
 const data=await parseTrustedFixture(raw),expected=(await manifest.text()).trim();
 if(!/^[a-f0-9]{64}$/.test(expected)||data.hash!==expected)throw Error("SHA-256 эталона не совпадает");
 return data;
}
