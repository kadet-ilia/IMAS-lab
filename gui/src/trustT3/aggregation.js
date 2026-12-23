// Scalar reference M5. Eligibility and proposal authenticity must be provided
// by the protected policy boundary. No access to simulation truth labels.
const ok=(x,m)=>{if(!x)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const clamp=(x,l,u)=>Math.max(l,Math.min(u,x));
export function aggregateM5(rows,{badBound,k=badBound,radius=1.25,gamma=1,minWeight=.05,min=-2,max=2,requireFullTrim=true}={}){
  ok(Array.isArray(rows)&&nat(badBound)&&nat(k)&&Number.isFinite(radius)&&radius>=0&&Number.isFinite(gamma)&&gamma>0&&unit(minWeight)&&minWeight>0&&Number.isFinite(min)&&Number.isFinite(max)&&min<=max,"invalid aggregation config");
  ok(rows.every(r=>r&&typeof r.id==="string"&&r.id&&typeof r.eligible==="boolean"),"invalid participant");
  ok(new Set(rows.map(r=>r.id)).size===rows.length,"duplicate participant");
  const a=rows.filter(r=>r.eligible);
  ok(a.every(r=>Number.isFinite(r.value)&&unit(r.lower)&&unit(r.authority)&&r.authority>0),"invalid eligible proposal");
  const abstain=reason=>({available:false,reason,eligible:a.length,value:null});
  if(a.length<=2*badBound)return abstain("no_byzantine_quorum");
  if(2*k>=a.length)return abstain("empty_trim");
  if(requireFullTrim&&k<badBound)return abstain("insufficient_trim");
  const sorted=[...a].sort((a,b)=>a.value-b.value||(a.id<b.id?-1:a.id>b.id?1:0));
  const n=sorted.length,median=sorted[Math.floor((n-1)/2)].value/2+sorted[Math.ceil((n-1)/2)].value/2;
  const kept=sorted.slice(k,n-k).map(r=>({id:r.id,value:clamp(r.value,median-radius,median+radius),weight:Math.max(minWeight,r.authority*r.lower**gamma)}));
  // Stable convex combination (normalize weights before multiplying values).
  const total=kept.reduce((s,r)=>s+r.weight,0);
  const value=clamp(kept.reduce((s,r)=>s+r.weight/total*r.value,0),min,max);
  return {available:true,value,eligible:n,retained:kept.length,median,fullTrim:k>=badBound,kept};
}
