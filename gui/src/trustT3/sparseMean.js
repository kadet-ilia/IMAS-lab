// Partial identification on a fixed, distinct provenance roster.
// Unobserved latent qualities may be arbitrary and depend on delivered values.
import {boundedMeanT3} from "./boundedMean.js";
export function sparseMeanT3(values,design){
 if(!Array.isArray(values)||!Array.from(values).every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw new RangeError("invalid sparse observations");
 const complete=boundedMeanT3(values,design),m=design.groups,f=design.badBound,r=values.length,k=m-r;
 const sum=values.reduce((a,b)=>a+b,0),h=m-f;
 const lowerFilled=[...values,...Array(k).fill(0)].sort((a,b)=>a-b);
 const loMedian=(lowerFilled[Math.floor((m-1)/2)]+lowerFilled[Math.floor(m/2)])/2;
 return {...complete,available:r>0,complete:k===0,missing:k,quorum:r>2*f,
  mean:r===m?complete.mean:null,detectorUpper:(sum+k)/m,admissionLowerMedian:loMedian,
  lower:Math.max(0,(sum-f)/h),upper:Math.min(1,(sum+k)/h)};
}
