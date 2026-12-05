import {E2_STAGE_AREAS,stageArea} from "./researchNavigation.js";
import {RESEARCH_CATALOG,RESEARCH_EVIDENCE} from "./researchCatalog.js";
// Counts describe catalog entries, not independent samples or accepted hypotheses.
export function summarizeResearchCatalog(catalog=RESEARCH_CATALOG,evidence=RESEARCH_EVIDENCE){
 if(!Array.isArray(catalog)||catalog.length!==50||!evidence||!/^[a-f0-9]{40}$/.test(evidence.sourceRef)||evidence.scientificAcceptance!==false||evidence.operationalApproval!==false)throw Error("Некорректный исторический реестр");
 const expected=new Set(Array.from({length:50},(_,i)=>"E2."+(i+1))),owners=Object.values(E2_STAGE_AREAS).flat();
 if(owners.length!==50||new Set(owners).size!==50||owners.some(n=>!expected.has("E2."+n)))throw Error("Некорректная принадлежность этапов");
 const byStatus={},byArea=Object.fromEntries(Object.keys(E2_STAGE_AREAS).map(k=>[k,0])),sources=new Set();
 const entries=catalog.map(r=>{
  if(!r||!expected.delete(r.id)||!r.title||!r.result||!r.status||r.scientificAcceptance!==false||r.operationalApproval!==false||!Array.isArray(r.sources)||!r.sources.length||r.sources.some(p=>typeof p!=="string"||!/^[A-Za-z0-9_.-]+$/.test(p)||p==="."||p==="..")||!Array.isArray(r.runIds)||r.runIds.some(n=>!Number.isSafeInteger(n)||n<=0))throw Error("Некорректный этап исторического реестра");
  const area=stageArea(Number(r.id.slice(3)));if(!area)throw Error("Нет направления этапа");
  byArea[area]++;byStatus[r.status]=(byStatus[r.status]??0)+1;r.sources.forEach(p=>sources.add(p));
  return {...r,area};
 });
 return {schema:"imas-r5-p2-catalog-v1",scope:"historical_registry_not_current_acceptance",sourceRef:evidence.sourceRef,asOf:evidence.asOf,total:entries.length,byArea,byStatus,sources:[...sources].sort(),campaigns:{first:evidence.first,confirmation:evidence.confirmation},entries,scientificAcceptance:false,operationalApproval:false,externalFieldValidation:false};
}
export const P2_REVIEW_REQUIREMENTS=Object.freeze([
 {id:"current_regression",title:"Единая редакция: численная, браузерная и security-регрессия",status:"external_ci_required",evidence:"Агрегированный протокол R5 с Git SHA, run ID и attempt; исторический успех не переносится."},
 {id:"native_data",title:"Независимые предметные наблюдения",status:"blocked",evidence:"Происхождение, сопоставленные наблюдения агентов, время, независимая разметка X."},
 {id:"loss_matrix",title:"Предметное обоснование цен решений",status:"blocked",evidence:"Согласованная матрица потерь и правила эскалации для целевого объекта."},
 {id:"study_design",title:"Предрегистрация полной проектной кампании",status:"blocked",evidence:"Сценарии, размеры выборок, множественность проверок, разделение поиска и подтверждения."},
 {id:"peer_review",title:"Независимая научная экспертиза",status:"blocked",evidence:"Проверка предпосылок, доказательств, контрпримеров и новизны."},
 {id:"operational_trials",title:"Испытания на целевой аппаратуре",status:"blocked",evidence:"Ресурсные ограничения, регламент операторов и воспроизводимые эксплуатационные испытания."}
]);
