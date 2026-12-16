// Offline calibration only. Each record is one independent bounded sampling
// unit (e.g. a run-level mean), not a correlated individual recommendation.
// Marginal mean confidence bounds DO NOT prove predictable conditional means.
export const T3_CONTEXT_CALIBRATION_VERSION="t3-context-calibration-0.8.0";
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
function summarize(rows,profiles,minUnits,alpha){
 ok(Array.isArray(rows)&&rows.length>0,"empty dataset");
 const ids=new Set(),groups=new Map(profiles.map(p=>[p,[]]));
 for(const r of rows){
  ok(r&&id(r.unitId)&&!ids.has(r.unitId)&&groups.has(r.profile)&&unit(r.quality),"invalid or duplicate sampling unit");
  ids.add(r.unitId);groups.get(r.profile).push(r.quality);
 }
 const perProfile=profiles.map(profile=>{
  const a=groups.get(profile),n=a.length;
  ok(n>=minUnits,"insufficient independent sampling units: "+profile);
  const mean=a.reduce((s,x)=>s+x,0)/n,radius=Math.sqrt(Math.log(profiles.length/alpha)/(2*n));
  return {profile,n,mean,radius,lower:Math.max(0,mean-radius)};
 });
 return {ids,perProfile};
}
export function calibrateContextProfiles({training,holdout,profiles,alpha=.05,minUnits=100,margin=.15}){
 ok(Array.isArray(profiles)&&profiles.length>0&&profiles.length<=32&&profiles.every(id)&&new Set(profiles).size===profiles.length,"invalid profiles");
 ok(alpha>0&&alpha<1&&Number.isSafeInteger(minUnits)&&minUnits>0&&unit(margin)&&margin<1,"invalid calibration configuration");
 // Separate budgets for training and held-out marginal means.
 const a=summarize(training,profiles,minUnits,alpha/2),b=summarize(holdout,profiles,minUnits,alpha/2);
 ok([...a.ids].every(x=>!b.ids.has(x)),"training/holdout unit leakage");
 const rows=a.perProfile.map((t,i)=>{
  const v=b.perProfile[i];
  return {profile:t.profile,training:t,holdout:v,candidate:t.lower,usable:t.lower>margin,holdoutSupported:v.lower>=t.lower};
 });
 return {version:T3_CONTEXT_CALIBRATION_VERSION,alpha,margin,rows,
  candidateProfiles:Object.fromEntries(rows.filter(r=>r.usable).map(r=>[r.profile,r.candidate])),
  supportedProfiles:Object.fromEntries(rows.filter(r=>r.usable&&r.holdoutSupported).map(r=>[r.profile,r.candidate])),
  readyForDeployment:false,scope:"independent-unit marginal means only; conditional lower bounds require additional justification"};
}
// Exact one-sided Clopper-Pearson upper bound by inversion. Trials, not ticks.
export function eventRateUpper(k,n,alpha=.05){
 ok(Number.isSafeInteger(k)&&Number.isSafeInteger(n)&&n>0&&k>=0&&k<=n&&alpha>0&&alpha<1,"invalid event count");
 if(k===n)return 1;if(k===0)return -Math.expm1(Math.log(alpha)/n);
 const logcdf=p=>{
  let log=n*Math.log1p(-p),max=log,scaled=1;
  for(let j=1;j<=k;j++){
   log+=Math.log((n-j+1)/j)+Math.log(p)-Math.log1p(-p);
   if(log>max){scaled=scaled*Math.exp(max-log)+1;max=log;}else scaled+=Math.exp(log-max);
  }
  return max+Math.log(scaled);
 };
 let lo=k/n,hi=1;for(let i=0;i<48;i++){const m=(lo+hi)/2;if(logcdf(m)>Math.log(alpha))lo=m;else hi=m;}return hi;
}
