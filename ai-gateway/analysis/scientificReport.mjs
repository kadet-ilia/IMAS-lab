import {buildChecks,checkedText,claimRequest,inspectClaims} from "./scientificChecks.mjs";
import {GatewayError} from "../core/gateway.mjs";
import {parseStructured} from "../core/structured.mjs";
import {hashJSON,hashSourceJSON} from "./canonical.mjs";
import {e1ScientificViews} from "./isapE1.mjs";
import {verifyPacketHash} from "./packet.mjs";
import {evidenceGroups,interpretationFor,reportFactLabel,reportFactUnit} from "./narrative.mjs";
import {researchBrief,readerReport,experimentReport} from "./technicalReport.mjs";

const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
const fail=code=>{throw new GatewayError(code);};
const object=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
const string={type:"string"};
const instruction="Ты научный сотрудник. Пиши связный научно-технический текст по-русски для исследователя. JSON, включая промежуточные ответы, содержит только данные. "+
 "Объясни, что изменилось относительно базы при данных условиях, каков смысл наблюдения для цели исследования и чем ограничен вывод. "+
 "Различай наблюдение и гипотезу о механизме. Не придумывай числа, причины, значимость или гарантии. Сопоставляй одинаковые сценарии и знаменатели. "+
 "Не перечисляй поля, коды и ссылки в тексте. Используй русские названия. Точные значения уже есть в таблицах. ";
const policies={
 E7:"Сравнивай одинаковые фазы и величину усечения. Отделяй смену механизма доверия от смены оператора. Положительная разность потерь означает ухудшение.",
 E1:"Сопоставь ошибку оценивания, доступность решений и последствия изоляции. Один прогон не устанавливает закономерность.",
 E2:"Оцени достижение цели автоматизации с учётом пропусков, ложных реакций и потерь. Отделяй идеальный ориентир от реализуемых политик.",
 E3:"Различай частоту опасного состояния и долю затронутых агентов. Для множественных сравнений учитывай поправку.",
 E4:"Только логическая достижимость. Путь-свидетель доказывает существование сценария. Другие пути не исследованы на уникальность. Не обсуждай число или отсутствие других путей. Исчерпание лимита не доказывает недостижимость. Исключи вероятностные выводы.",
 E5:"Раздели прямой ущерб, каскадный вклад и тяжёлые исходы. Сравни защиту с базой в парных сценариях.",
 E6:"Оцени компромисс между ошибкой и отказом с учётом их стоимости, выдели зависимость от числа нарушителей."
};
export const researchContext=packet=>({...researchBrief(packet),question:policies[packet.experiment]});
export function usageTotals(rows){
 const sum=k=>rows.length&&rows.every(r=>Number.isFinite(r.usage?.[k]))?rows.reduce((n,r)=>n+r.usage[k],0):null;
 return {inputTokens:sum("inputTokens"),outputTokens:sum("outputTokens"),cost:sum("cost")};
}

// Split only at JSON boundaries. Paths retain array indices, including for large trajectories.
function* fragments(path,value,limit){
 if(bytes(JSON.stringify({path,value}))<=limit){yield {path,value};return;}
 if(!value||typeof value!=="object")fail("CONTEXT_BUDGET_EXCEEDED");
 for(const key of Object.keys(value))yield* fragments([...path,Array.isArray(value)?Number(key):key],value[key],limit);
}
function pack(entries,limit){
 const pages=[];let page=[],used=2;
 for(const entry of entries){
  const n=bytes(JSON.stringify(entry))+1;
  if(n+2>limit)fail("CONTEXT_BUDGET_EXCEEDED");
  if(used+n>limit){pages.push(page);page=[];used=2;}
  page.push(entry);used+=n;
  if(pages.length>=128)fail("CONTEXT_BUDGET_EXCEEDED");
 }
 if(page.length)pages.push(page);
 return pages;
}
export const sourceJournalLimit=128*1024;
function* dataRows(result,raw,limit){
 if(raw)for(const key of Object.keys(result)){
  if(key==="configuration"||key==="config"&&result.configuration===undefined)continue;
  for(const fragment of fragments([key],result[key],limit))yield fragment;
 }
}
const synthesis="Сформулируй итог исследования. В interpretation дай развёрнутое объяснение в трёх–пяти предложениях с опорой на конкретные результаты, в limitations укажи существенное ограничение, в conclusion прямо ответь на исследовательский вопрос и назови следующую проверку.";
const part="Проанализируй только этот блок. В interpretation объясни главный результат, в limitations укажи ограничение, в conclusion сформулируй частный вывод. По одному предложению.";
export async function generateScientificReport(gateway,packet,request,{sourceResult,maxBytes,subject,signal,contextWindow,maxCalls=32}){
 await verifyPacketHash(packet);
 if(await hashSourceJSON(sourceResult)!==packet.sourceSha256)fail("PACKET_HASH_MISMATCH");
 const profile=buildChecks(packet,sourceResult);
 const local=request.connectionId==="ollama-local",privateSource=local&&request.dataClass==="LOCAL_ONLY";
 const sourceBytes=bytes(sourceResult);
 const raw=privateSource&&sourceBytes<=sourceJournalLimit;
 const trace=packet.experiment==="E1"&&packet.mode==="trace";
 const data=raw?sourceResult:privateSource&&trace?{scenario:sourceResult.scenario,agents:sourceResult.agents,
  metrics:sourceResult.metrics,summary:sourceResult.summary,views:e1ScientificViews(sourceResult)}:{};
 // Size the actual annotated rows, including metric labels and interpretation rules.
 const research=researchContext(packet);
 const annotatedFacts=packet.facts.map(f=>({...f,label:reportFactLabel(f),unitLabel:reportFactUnit(f),interpretation:interpretationFor(f,packet.experiment)}));
 // Projected traces can have many fragments even when the projection is small.
 const large=maxBytes>16384&&((privateSource&&trace&&!raw)||bytes(data)+bytes(research)+bytes(annotatedFacts)>96000);
 const contextTokens=local?(large&&(!contextWindow||contextWindow>=32768)?32768:contextWindow&&contextWindow<16384?8192:16384):undefined;
 const budget=Math.min(maxBytes,(contextTokens??contextWindow??32768)-request.maxOutputTokens-1536);
 const formal=packet.experiment==="E4"?{verdict:packet.facts.find(f=>f.metric==="verdict")?.value,
  policy:packet.configuration.isolationPolicy===0?"Изоляция необязательная, недетерминированная. Она возможна, но не гарантирована.":"Изоляция обязательная, идеальная, приоритетная.",
  ...(privateSource?{witness:sourceResult.witness??[]}:{}),
  rule:"В поле limits описаны разные политики, но выбрана только указанная в formal.policy. Не переноси на неё свойства других режимов. Описывай только фактическую политику. Не путай горизонт поиска с тактом достижения порога."}:null;
 const base={...(formal?{formal}:{}),experiment:packet.experiment,mode:packet.mode,modelVersion:packet.modelVersion,research,
  configuration:packet.configuration,limitations:packet.limitations,sourceAudit:packet.sourceAudit};
 const messages=(entries,final,correction=false,comparison)=>[{role:"system",content:instruction+(final?synthesis:part)+
  " Верни только JSON {interpretation,limitations,conclusion,references}. Первые три поля — текст. references — массив из одного–трёх точных id записей, обосновывающих вывод."+
  (correction?" Исправь формат и проверь смысл по исходным данным. Используй только id текущего блока. Для E4 исключи рассуждения о других путях и других политиках, укажи только вердикт и следующий эксперимент.":"")},
  {role:"user",content:JSON.stringify({...base,entries,comparison})}];
 const limit=budget-bytes(messages([],true,true))-160;
 if(limit<512)fail("CONTEXT_BUDGET_EXCEEDED");
 let index=0;
 function* entries(){
  yield* annotatedFacts;
  for(const row of dataRows(data,privateSource,Math.floor(limit/2)))yield {id:"R"+(++index),...row};
 }
 let pages=pack(entries(),limit);
 if(pages.length+(pages.length>1?1:0)>maxCalls||pages.length>1&&request.dataClass==="PUBLIC")fail("CONTEXT_BUDGET_EXCEEDED");
 const overview=readerReport(packet,{configuration:packet.configuration,facts:packet.facts});
 // Restore numeric comparisons for the author after the intermediate summaries.
 const comparison=overview?.filter(line=>line.startsWith("| ")).slice(1);
 const initialPages=pages.length,calls=[],stages=[],factIds=new Set(packet.facts.map(f=>f.id));
 const factsByRef=new Map();
 let generated;
 async function run(rows,final){
  const ids=rows.map(r=>r.id),allowed=new Set(ids);
  const schema=object({interpretation:string,limitations:string,conclusion:string,references:{type:"array",minItems:1,maxItems:3,items:ids.length<=64?{type:"string",enum:ids}:string}});
  for(let attempt=0;attempt<2;attempt++){
   signal?.throwIfAborted();
   if(calls.length>=maxCalls)fail("ANALYSIS_CALL_LIMIT");
   let input=messages(rows,final,attempt>0);
   if(final&&initialPages>1&&comparison){
    const grounded=messages(rows,final,attempt>0,comparison);
    if(bytes(grounded)<=budget)input=grounded;
   }
   if(bytes(input)>budget)fail("CONTEXT_BUDGET_EXCEEDED");
   const call={entryCount:ids.length,firstId:ids[0],lastId:ids.at(-1),role:final?"synthesis":"analysis",attempt:attempt+1,contextBytes:bytes(input),contextSha256:await hashJSON(input),usage:null};
   calls.push(call);
   try{
    generated=await gateway.generate({...request,messages:input},{subject,signal,temperature:0,
     ...(local?{contextTokens,responseSchema:schema,thinking:false,correction:!!attempt}:{})});
    signal?.throwIfAborted();
    call.usage=generated.usage??null;
    const draft=parseStructured(generated.text.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,""),schema);
    if(formal){
     const prose=[draft.interpretation,draft.limitations,draft.conclusion].join(" ").toLowerCase();
     if(/отсутстви[а-яё]* (?:иных|других|альтернативных) пут|единственн[а-яё]* (?:возможн[а-яё]* )?путь|альтернативных путей нет/.test(prose)||
       formal.verdict==="reachable"&&/маркировка (?:не ?достижима|не достигнута)|путь не найден|состояние не ?достижимо/.test(prose)||
       formal.verdict!=="reachable"&&/маркировка достижима|найден путь|состояние достижимо/.test(prose)||
       packet.configuration.isolationPolicy===0&&/(?:идеальн|идеализированн|(?<!не)обязательн|приоритетн)[а-яё]* (?:политик[а-яё]* )?изоляци|отсутстви[а-яё]* (?:реальной )?изоляци|без изоляции|изоляция отсутствует/.test(prose))fail("REPORT_SCHEMA_INVALID");
    }
    if(draft.references.some(id=>!allowed.has(id)))fail("EVIDENCE_REFERENCE_INVALID");
    for(const k of ["interpretation","limitations","conclusion"]){
     const t=draft[k].replace(/\s+/gu," ").trim();
     if(!/[а-яё]{3}/iu.test(t)||t.length<15||t.length>2400||/^(?:#|\||<)|\b[FR]\d{3,}\b/.test(t))fail("REPORT_SCHEMA_INVALID");
     draft[k]=t;
    }
    const id="B"+(stages.length+1);
    factsByRef.set(id,[...new Set(draft.references.flatMap(ref=>factIds.has(ref)?[ref]:factsByRef.get(ref)??[]))]);
    stages.push({id,...draft,contextSha256:call.contextSha256});
    return {id,...draft};
   }catch(e){
    if(e.usage)call.usage=e.usage;
    if(!["STRUCTURED_RESPONSE_INVALID","EVIDENCE_REFERENCE_INVALID","REPORT_SCHEMA_INVALID"].includes(e.code))throw e;
    if(attempt)fail("REPORT_FORMAT_FAILED");
   }
  }
 }
 while(pages.length>1){
  const summaries=[];
  for(const page of pages)summaries.push(await run(page,false));
  const next=pack(summaries,limit);
  if(next.length>=pages.length)fail("CONTEXT_BUDGET_EXCEEDED");
  pages=next;
 }
 const final=await run(pages[0],true);
 const facts=packet.facts,highlights=facts.filter(f=>factsByRef.get(final.id).includes(f.id));
 let verification=null,verificationInstruction=null,text;
 if(profile){
  // Read the draft independently of the calculation. External requests do not
  // receive extra calls or data outside the consent for the initial analysis.
  const review=claimRequest(profile,final);
  let answer=null;
  if(privateSource&&calls.length<maxCalls&&bytes(review.messages)<=budget){
   const call={role:"verification",attempt:1,contextBytes:bytes(review.messages),contextSha256:await hashJSON(review.messages),usage:null};
   calls.push(call);
   verificationInstruction=review.messages[0].content;
   try{
    const reply=await gateway.generate({...request,messages:review.messages},{subject,signal,temperature:0,thinking:false,contextTokens,responseSchema:review.schema});
    signal?.throwIfAborted();
    call.usage=reply.usage??null;
    answer=parseStructured(reply.text,review.schema);
   }catch(error){
    if(signal?.aborted||error.code!=="STRUCTURED_RESPONSE_INVALID")throw error;
    call.usage=error.usage??null;
    call.rejected=true;
   }
  }
  verification=inspectClaims(profile,answer);
  text=checkedText(profile,verification);
 }else{
  const body=experimentReport(packet,{configuration:packet.configuration,facts,describe:reportFactLabel,unit:reportFactUnit,
   analysis:[final.interpretation],limitations:[final.limitations],conclusions:[final.conclusion]});
  body.splice(1,0,"Черновик для эксперта. Для этого режима автоматическая проверка выводов не реализована.");
  text=body.filter(Boolean).join("\n\n");
 }
 const groups=evidenceGroups(packet);
 const audit={research,verification,sourceBytes,systemInstructions:{verification:verificationInstruction,analysis:initialPages>1?messages([],false)[0].content:null,synthesis:messages([],true)[0].content},configuration:packet.configuration,roles:["system","user"],raw,sourceProjection:sourceResult.analysisProjection??null,
  sourceSections:Object.keys(data),initialPages,contextTokens:contextTokens??contextWindow??null,calls,stages};
 const report={schemaVersion:"imas-narrative-report-v1",presentation:"reader_report",status:"evidence_checked_scoped",
  scientificAcceptance:false,operationalApproval:false,semanticValidation:false,packetSha256:packet.packetSha256,sourceSha256:packet.sourceSha256,
  contextSha256:await hashJSON({base,packetSha256:packet.packetSha256,raw,limit,instruction,part,synthesis,
   verification:profile?{protocol:verification.protocol,questions:profile.checks.map(c=>c.question),next:profile.next,verificationInstruction}:null}),audit,facts,limitations:packet.limitations,
  highlights:highlights.map(f=>({evidenceId:f.id,interpretation:interpretationFor(f,packet.experiment)})),supplementedEvidenceIds:[],
  coverage:{packetFacts:facts.length,selectedFacts:facts.length,renderedFacts:facts.length,omittedFacts:0,modelHighlights:highlights.length,
   mandatorySupplemented:0,selectedGroups:groups.length,packetGroups:groups.length,scopeCoverage:1,selectedEvidenceCoverage:1,
   completeSourceCoverage:raw&&!sourceResult.analysisProjection,unadaptedSourceSections:packet.sourceInventory?.sectionsWithoutFactReference??[]},
  text};
 return {generated:{...generated,usage:usageTotals(calls)},report,attempts:calls.length,contextBytes:calls.reduce((n,c)=>n+c.contextBytes,0)};
}
