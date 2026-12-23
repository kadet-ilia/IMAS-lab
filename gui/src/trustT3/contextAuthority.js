// Adapter for an independent pre-observation context authority roster.
// Authenticity and distinct trust domains must be provided externally.
// When at least one authority is valid, the UNION of claims contains a
// valid context. Never intersect reports or choose the optimistic claim.
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export function createContextAuthorityT3({scope,authorities,profiles,profileSets={},verifyAssertion}={}){
 ok(id(scope)&&Array.isArray(authorities)&&authorities.length>=2&&authorities.length<=32&&Array.from(authorities).every(id)&&new Set(authorities).size===authorities.length,"invalid independent authority roster");
 ok(Array.isArray(profiles)&&profiles.length>0&&profiles.length<=32&&Array.from(profiles).every(id)&&new Set(profiles).size===profiles.length&&typeof verifyAssertion==="function","invalid authority profile registry");
 const roster=new Set(authorities),base=new Set(profiles),labels=new Map(profiles.map(k=>[k,[k]]));
 ok(profileSets&&Object.getPrototypeOf(profileSets)===Object.prototype,"invalid authority profile sets");
 for(const [k,v] of Object.entries(profileSets)){
  ok(id(k)&&!labels.has(k)&&Array.isArray(v)&&v.length>0&&Array.from(v).every(x=>base.has(x))&&new Set(v).size===v.length,"invalid authority set");
  labels.set(k,[...v].sort());
 }
 return function verifyContext(record,proof){
  if(!record||!id(record.context)||!Number.isSafeInteger(record.tick)||record.tick<1||!labels.has(record.profile)||!Array.isArray(proof?.assertions)||proof.assertions.length!==roster.size)return false;
  const epoch=record.epoch??null;
  if(epoch!==null&&(!Number.isSafeInteger(epoch)||epoch<1))return false;
  const seen=new Set(),union=new Set();
  for(const x of proof.assertions){
   if(!x||!roster.has(x.authority)||seen.has(x.authority)||!labels.has(x.profile))return false;
   seen.add(x.authority);
   const canonical=Object.freeze({domain:"IMAS/T3/context-authority/v1",scope,epoch,tick:record.tick,context:record.context,authority:x.authority,profile:x.profile});
   if(verifyAssertion(canonical,x.proof)!==true)return false;
   for(const k of labels.get(x.profile))union.add(k);
  }
  const expected=labels.get(record.profile);
  return union.size===expected.length&&expected.every(k=>union.has(k));
 };
}
