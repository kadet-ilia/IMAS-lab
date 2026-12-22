// Explicit inventory of scientific summary sections, not a generic numeric extractor.
// Coordinates, configuration numbers, raw journals and telemetry are not silently
// interpreted as metrics. A reference records provenance, not scientific validity.
const esc=k=>String(k).replaceAll("~","~0").replaceAll("/","~1");
const unesc=k=>k.replaceAll("~1","/").replaceAll("~0","~");
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const pointer=(source,path)=>path.split("/").slice(1).reduce((x,k)=>x?.[unesc(k)],source);
const e1Sections=["/metrics","/summary","/isolation_audit","/bootstrap_comparisons","/aggregate_points","/controller_points","/paired_points","/main_effects","/interaction_effects","/ablation_rows","/ablation_controller_rows","/ablation_contrasts","/p2/grid","/p2/global/indices","/p2/pareto","/p2/robustCandidates","/primary","/pilot","/paired_rmse","/arms","/contrasts","/operators","/operator_contrasts","/operator_interactions","/engineering","/theorem","/acceptance"];
const otherSections=["/rows","/pairedEffects","/scenarioMetrics","/robustnessSensitivity","/statesByTime","/witness","/oracleBenchmark","/multipleTesting"];
function sectionsFor(experiment,r){
 if(experiment==="E7")return ["/contrasts","/rows"];
 if(experiment==="E1")return e1Sections;
 if(experiment!=="E2")return otherSections;
 if(Array.isArray(r.metrics))return ["/metrics"];
 if(Array.isArray(r.checkpoints))return ["/checkpoints","/paired","/exact"];
 const paths=[];
 // Audit exported summary tables only; nested specialized outputs are listed as
 // separate sections so that unadapted summaries remain visible.
 const descend=(value,path,depth)=>{
  if(Array.isArray(value)){paths.push(path);return;}
  if(!object(value))return;
  if(depth===0){paths.push(path);return;}
  let children=0;
  for(const [k,v] of Object.entries(value))if(Array.isArray(v)||object(v)){children++;descend(v,path+"/"+esc(k),depth-1);}
  if(!children||Object.values(value).some(v=>v===null||["number","boolean","string"].includes(typeof v)))paths.push(path);
 };
 if(object(r.tables))for(const [k,v] of Object.entries(r.tables))descend(v,"/tables/"+esc(k),2);
 return paths;
}
export function buildExtractionInventory(experiment,source,facts){
 const paths=[...new Set(sectionsFor(experiment,source))].sort();
 const refs=new Set(facts.flatMap(f=>f.sources));
 const sections=[];
 for(const path of paths){
  const value=pointer(source,path);
  if(!Array.isArray(value)&&!object(value))continue;
  const array=Array.isArray(value),rows=array?value:[value];
  const relevant=[...refs].filter(p=>p===path||p.startsWith(path+"/"));
  const referenced=new Set();
  if(array)for(const p of relevant){
   const i=Number(p.slice(path.length+1).split("/")[0]);
   if(Number.isSafeInteger(i)&&i>=0&&i<rows.length)referenced.add(i);
  }else if(relevant.length)referenced.add(0);
  const fields=new Map();
  for(let i=0;i<rows.length;i++){
   if(!object(rows[i]))continue;
   for(const [k,v] of Object.entries(rows[i])){
    if(v!==null&&typeof v!=="number")continue;
    const fieldPath=path+(array?"/"+i:"")+"/"+esc(k);
    if(refs.has(fieldPath))continue;
    fields.set(k,(fields.get(k)??0)+1);
   }
  }
  const columns=[...fields].sort(([a],[b])=>a<b?-1:a>b?1:0);
  sections.push({path,rows:rows.length,referencedRows:referenced.size,rowsWithoutFactReference:rows.length-referenced.size,
   unlinkedNumericOrNullColumns:columns.slice(0,64).map(([field,occurrences])=>({field,occurrences})),additionalUnlinkedColumns:Math.max(0,columns.length-64)});
 }
 return {schemaVersion:"imas-source-inventory-v1",registeredFactCount:facts.length,summarySections:sections,
  sectionsWithoutFactReference:sections.filter(s=>s.rows>0&&s.referencedRows===0).map(s=>s.path),
  completeSourceCoverage:false,scope:"Inventory of selected scientific summary sections; unlinked numeric/null fields may be coordinates, diagnostics or unadapted metrics. Not proof of metric or scientific completeness."};
}
