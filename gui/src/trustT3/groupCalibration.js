// Diagnostic calibration of the actual group statistic, not individual reports.
// Assumptions: fixed observed groups, >=m-f honest groups with independent
// threshold indicators and conditional success probabilities >=p. Byzantine
// groups can submit arbitrary [0,1] scores. This is not field calibration.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
function binomialLaw(n,p){
 let a=[1];for(let j=0;j<n;j++){const b=Array(j+2).fill(0);for(let i=0;i<a.length;i++){b[i]+=a[i]*(1-p);b[i+1]+=a[i]*p;}a=b;}return a;
}
export function groupMedianLowerT3({groups,badBound,successProbability,threshold=1}={}){
 ok(Number.isSafeInteger(groups)&&groups>=1&&groups<=159&&Number.isSafeInteger(badBound)&&badBound>=0&&badBound<groups/2&&unit(successProbability)&&unit(threshold),"invalid group-statistic calibration");
 const honest=groups-badBound,law=binomialLaw(honest,successProbability);
 const tail=k=>law.slice(k).reduce((s,x)=>s+x,0);
 const k=Math.floor(groups/2);
 // For even groups, median averages the two central order statistics.
 const expectedIndicator=groups%2?tail(k+1):(tail(k)+tail(k+1))/2;
 return {groups,badBound,honest,successProbability,threshold,lower:Math.min(1,threshold*expectedIndicator),scope:"conditional independent honest threshold indicators, fixed groups; worst-case Byzantine zeros"};
}
export function syntheticMedianCalibrationT3({n=21,badBound=4,honestQuality=.92,noiseSigma=.02,threshold=.95,margin=.15}={}){
 ok(Number.isSafeInteger(n)&&n>=3&&n<=160&&unit(honestQuality)&&Number.isFinite(noiseSigma)&&noiseSigma>=0&&unit(threshold)&&threshold<1&&unit(margin),"invalid synthetic generator");
 // Given Bernoulli success, clipped 1+Gaussian noise crosses threshold
 // with probability >=1-exp(-(1-threshold)^2/(2*sigma^2)).
 // Ignore crossings on Bernoulli failures; this is conservative.
 const crossing=noiseSigma===0?1:1-Math.exp(-((1-threshold)**2)/(2*noiseSigma**2));
 const r=groupMedianLowerT3({groups:n-1,badBound,successProbability:honestQuality*crossing,threshold});
 return {...r,n,honestQuality,noiseSigma,margin,usableForCurrentContextConfig:r.lower>margin,scope:"complete fixed independent synthetic group observations; no missingness or field guarantee"};
}
