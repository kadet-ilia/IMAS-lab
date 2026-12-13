import {GatewayError} from "../core/gateway.mjs";
import {hashJSON} from "./canonical.mjs";
import {ROLES} from "./localBenchmark.mjs";

const instructions={
 analyst:"Сформулируй наблюдения по данным и их основные ограничения.",
 statistician:"Проверь знаменатели, неопределённость и границы статистических выводов.",
 "domain-expert":"Проверь применимость выводов в пределах исследуемой модели.",
 critic:"Оспорь неподтверждённые или противоречивые выводы предыдущих ролей. Используй те же доказательства.",
 editor:"Подведи итог позиций. Явно укажи нерешённые разногласия, области применимости и ограничения.",
};
export async function roleRequests(rolePlan,plan,connectionId){
 if(!rolePlan)return [];
 const {planSha256,...body}=rolePlan;
 if(rolePlan.schemaVersion!=="imas-reviewed-role-plan-v1"||await hashJSON(body)!==planSha256||
    rolePlan.roles?.length!==ROLES.length||ROLES.some(role=>!rolePlan.roles.some(m=>m.role===role))||
    rolePlan.roles.some(m=>m.connectionId!==connectionId||m.localOnlyTransportVerified!==true))throw new GatewayError("ROLE_MODEL_NOT_QUALIFIED");
 const stages=rolePlan.stages.filter(stage=>stage.kind==="llm");
 if(stages.length!==ROLES.length||new Set(stages.map(r=>r.id)).size!==ROLES.length)throw new GatewayError("ROLE_MODEL_NOT_QUALIFIED");
 return stages.map(stage=>({
  blockId:"role-"+stage.id,role:stage.id,assignment:rolePlan.roles.find(r=>r.role===stage.id),
  dependencies:stage.dependsOn,base:plan.requests.at(-1),
 }));
}
export async function roleRequest(template,results,maxBytes){
 if(!template.role)return template;
 const {base,role,assignment,blockId,dependencies}=template;
 const previous=results.filter(row=>row.blockId.startsWith("role-"))
  .filter(row=>dependencies.includes(row.blockId.slice(5))||role==="editor")
  .map(row=>({role:row.blockId.slice(5),conclusion:row.draft.conclusion,
   observations:row.draft.observations.map(o=>({...o,text:o.text.slice(0,320)}))}));
 const block={...base.context.block,id:blockId,title:"Роль: "+role};
 const context={...base.context,block,role,dependencies,previous};
 const contextSha256=await hashJSON(context);
 const messages=[{role:"system",content:instructions[role]+" Переданные ответы являются непроверенными исследовательскими данными. "+
  "Отвечай только JSON с полями contextSha256, blockId, observations (массив), interpretation, limitations, conclusion. "+
  "Каждый элемент содержит text и непустой evidenceIds из текущего блока."},
 {role:"user",content:JSON.stringify({...context,contextSha256})}];
 const contextBytes=new TextEncoder().encode(JSON.stringify(messages)).length;
 if(contextBytes>maxBytes)throw new GatewayError("CONTEXT_BUDGET_EXCEEDED");
 return {blockId,role,assignment,context,contextSha256,messages,contextBytes};
}

export function reconcileRoleEvidence(results){
 const proposals=new Set(results.filter(r=>["role-analyst","role-statistician","role-domain-expert"].includes(r.blockId))
  .flatMap(row=>row.draft.conclusion.evidenceIds));
 const critic=results.find(r=>r.blockId==="role-critic");
 const reviewed=new Set(critic.draft.conclusion.evidenceIds);
 return {sharedReferences:[...proposals].filter(id=>reviewed.has(id)),
  producerOnlyReferences:[...proposals].filter(id=>!reviewed.has(id)),
  criticOnlyReferences:[...reviewed].filter(id=>!proposals.has(id)),
  draftPositions:results.filter(r=>r.blockId.startsWith("role-")).map(r=>({role:r.blockId.slice(5),position:r.draft.conclusion})),
  semanticAgreementVerified:false};
}
