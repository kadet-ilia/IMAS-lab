// Structural and model-based attainability diagnostics, not authorization.
// Independent homogeneous honest delivery and binary quality are an explicit
// auxiliary model. Faults may all be missing or low. No field transfer claim.
import {sequentialConfig,sequentialLower} from "./sequential.js";
import {requiredDeliveryT3} from "./adaptiveRoster.js";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
export function qualificationAttainabilityT3({model={},sampleMean,remaining,n=0,sum=0}={}){
 const c=sequentialConfig(model);
 ok(unit(sampleMean)&&Number.isSafeInteger(remaining)&&remaining>=0&&Number.isSafeInteger(n)&&n>=0&&n+remaining<=c.horizon&&Number.isFinite(sum)&&sum>=0&&sum<=n,"invalid attainability design");
 function first(rate){for(let k=0;k<=remaining;k++){const m=n+k;if(m>=c.minSamples&&sequentialLower(m,Math.min(m,sum+k*rate),c)>=c.admitLower)return k;}return null;}
 return {requiredAdditionalIdeal:first(1),requiredAdditionalAtMean:first(sampleMean),scope:"ideal upper path and deterministic mean path; neither is a probability or a prediction of realized qualification",operationalAuthorization:false};
}
export function binaryRosterAttainabilityT3({m,f,delivery,quality}={}){
 requiredDeliveryT3(m,f);ok(m<=159&&unit(delivery)&&unit(quality),"invalid binary roster design");
 // DP over (delivered honest count, high honest count). Corrupt groups
 // choose zero or withhold; withholding minimizes quorum without changing
 // the lower-completed median. h=m-f is the worst-case honest count.
 const h=m-f,w=h+1;let p=new Float64Array(w*w);p[0]=1;
 for(let i=0;i<h;i++){const next=new Float64Array(w*w);for(let r=0;r<=i;r++)for(let k=0;k<=r;k++){const z=p[r*w+k];next[r*w+k]+=z*(1-delivery);next[(r+1)*w+k]+=z*delivery*(1-quality);next[(r+1)*w+k+1]+=z*delivery*quality;}p=next;}
 let total=0,quorum=0,mean=0,positive=0,full=0;
 for(let r=0;r<=h;r++)for(let k=0;k<=r;k++){const z=p[r*w+k];total+=z;if(r<=2*f)continue;quorum+=z;const q=k>m/2?1:m%2===0&&k===m/2?.5:0;mean+=z*q;positive+=z*Number(q>=.5);full+=z*Number(q===1);}
 return {m,f,delivery,quality,requiredDelivery:requiredDeliveryT3(m,f),mass:total,quorumProbability:quorum,meanLowerCompletedMedian:mean,qualityGateProbability:positive,strictMajorityProbability:full,scope:"auxiliary independent binary honest model, all f adversarial groups withhold; missing gate encoded zero; not actual E1 distribution"};
}
