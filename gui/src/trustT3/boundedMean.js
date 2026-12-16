// Bounded-contamination interval for the unknown mean of honest observed groups.
// Fixed count and fixed group provenance are assumptions; no independence needed.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
export function boundedMeanT3(values,{groups,badBound}={}){
 ok(Number.isSafeInteger(groups)&&groups>=1&&groups<=159&&Number.isSafeInteger(badBound)&&badBound>=0&&2*badBound<groups,"invalid fixed group design");
 ok(Array.isArray(values)&&values.length<=groups&&values.every(unit),"invalid group values");
 if(values.length!==groups)return {available:false,observed:values.length,mean:null,lower:null,upper:null};
 const sum=values.reduce((a,b)=>a+b,0),h=groups-badBound;
 return {available:true,observed:groups,mean:sum/groups,lower:Math.max(0,(sum-badBound)/h),upper:Math.min(1,sum/h)};
}
export function boundedMeanProfilesT3(profiles,{groups,badBound}={}){
 boundedMeanT3([],{groups,badBound});
 ok(profiles&&Object.getPrototypeOf(profiles)===Object.prototype&&Object.keys(profiles).length>0&&Object.values(profiles).every(unit),"invalid honest group profile");
 return Object.freeze(Object.fromEntries(Object.entries(profiles).map(([k,b])=>[k,b*(groups-badBound)/groups])));
}
// Synthetic clipped Bernoulli plus zero-mean noise with E|noise| <= sigma.
// Not an empirical or field calibration.
export function syntheticHonestLowerT3(p,sigma){
 ok(unit(p)&&Number.isFinite(sigma)&&sigma>=0,"invalid generator");
 return Math.max(0,p-sigma);
}

// Offline diagnostics only. A median of peer lower endpoints is a lower
// bound on at least one honest peer's observed honest-group mean when
// the peer count exceeds twice the target fault bound.
export function diagnoseBoundedContextT3(intervals,{targetBadBound,gap=.1,lowThreshold=.5}={}){
 ok(Array.isArray(intervals)&&Number.isSafeInteger(targetBadBound)&&targetBadBound>=0&&unit(gap)&&unit(lowThreshold),"invalid target diagnostic");
 ok(intervals.every(x=>x===null||x.available===false||x.available===true&&unit(x.lower)&&unit(x.upper)&&x.lower<=x.upper),"invalid interval");
 const med=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.ceil((s.length-1)/2)])/2;};
 const observed=intervals.filter(x=>x?.available);
 const commonLow=observed.length>2*targetBadBound?med(observed.map(x=>x.upper))<lowThreshold:null;
 const relative=intervals.map((x,i)=>{
  const peers=intervals.filter((v,j)=>j!==i&&v?.available);
  if(!x?.available||peers.length<=2*targetBadBound)return {available:false,referenceLower:null,deficitLower:null,individualDeficit:false};
  const referenceLower=med(peers.map(v=>v.lower)),deficitLower=referenceLower-x.upper;
  return {available:true,referenceLower,deficitLower,individualDeficit:deficitLower>gap};
 });
 return {commonLow,relative,scope:"deterministic observed honest-group interval; not a test of latent compromise or conditional means"};
}
