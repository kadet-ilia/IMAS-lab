// Immutable provenance registry. Authenticator is a trusted synchronous adapter,
// not a PKI implementation. All four components are mandatory; missing is not zero.
const ok=(x,m)=>{if(!x)throw new RangeError(m)};
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
export const T3_QUALITY_WEIGHTS=Object.freeze({data:.4,behavior:.2,result:.25,consistency:.15});
export function qualityT3(components,weights=T3_QUALITY_WEIGHTS){
  const keys=Object.keys(T3_QUALITY_WEIGHTS);
  ok(components&&weights&&keys.every(k=>unit(components[k])&&unit(weights[k])),"missing or invalid quality component");
  const total=keys.reduce((s,k)=>s+weights[k],0);ok(Math.abs(total-1)<1e-12,"weights must sum to one");
  return Math.min(1,Math.max(0,keys.reduce((s,k)=>s+components[k]*weights[k],0)));
}
export function createEvidenceRegistry({entries,authenticate,weights=T3_QUALITY_WEIGHTS}){
  ok(Array.isArray(entries)&&entries.length>0&&typeof authenticate==="function","registry and authenticator required");
  const map=new Map();
  for(const e of entries){ok(e&&id(e.agent)&&id(e.group)&&!map.has(e.agent),"invalid or duplicate identity");map.set(e.agent,e.group);}
  const w=Object.freeze({...weights});
  qualityT3({data:0,behavior:0,result:0,consistency:0},w);
  function verifyEvidence(event,proof){
    if(!event||!map.has(event.observer)||!map.has(event.target)||!proof||typeof proof!=="object")return null;
    let q;try{q=qualityT3(proof.components,w);}catch{return null;}
    if(!unit(event.q)||Math.abs(q-event.q)>1e-12)return null;
    const components=Object.freeze(Object.fromEntries(Object.keys(T3_QUALITY_WEIGHTS).map(k=>[k,proof.components[k]])));
    const signed=Object.freeze({...event,components,group:map.get(event.observer)});
    if(authenticate(signed,proof.signature)!==true)return null;
    return Object.freeze({verified:true,group:map.get(event.observer)});
  }
  return Object.freeze({verifyEvidence,groupOf:agent=>map.get(agent)??null});
}
