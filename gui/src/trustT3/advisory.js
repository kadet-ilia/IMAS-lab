// Explicit operator-only degraded mode. No trust certificate, no automatic
// decision. Distinct registered identities and the global fault bound are
// external assumptions. Guarantees concern observed CLIPPED honest values.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export function advisoryTrimT3(rows,{badBound,min=-2,max=2}={}){
 ok(Array.isArray(rows)&&Number.isSafeInteger(badBound)&&badBound>=0&&Number.isFinite(min)&&Number.isFinite(max)&&min<=max,"invalid advisory config");
 ok(Array.from(rows).every(r=>r&&typeof r.id==="string"&&r.id.length>0&&typeof r.available==="boolean"&&(!r.available||Number.isFinite(r.value)))&&new Set(rows.map(r=>r.id)).size===rows.length,"invalid or duplicate advisory identity");
 const a=rows.filter(r=>r.available).map(r=>Math.max(min,Math.min(max,r.value))).sort((a,b)=>a-b),n=a.length,f=badBound;
 const base={observed:n,badBound:f,operationalAuthorization:false,operatorReviewRequired:true,scope:"observed clipped honest proposals under fixed global fault bound; not correctness or trust"};
 if(n<=2*f)return {...base,available:false,value:null,honestMeanInterval:null,reason:"no_byzantine_quorum"};
 const mean=x=>x.reduce((s,v)=>s+v/x.length,0);
 const value=mean(a.slice(f,n-f)),lo=mean(a.slice(0,n-f)),hi=mean(a.slice(f));
 return {...base,available:true,value,honestMeanInterval:[lo,hi],reason:"qualified_decision_unavailable"};
}
