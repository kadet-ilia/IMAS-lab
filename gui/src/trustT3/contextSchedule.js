// Exogenous, fixed before a run. Generator quality and declared profile are
// separate: a profile may be missing or misspecified. Not a calibrated law.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
export function validateT3ContextSchedule(raw,horizon,profiles=null){
 if(raw===undefined||raw===null)return null;
 ok(Number.isSafeInteger(horizon)&&horizon>0&&Array.isArray(raw)&&raw.length>0&&raw.length<=horizon,"invalid context schedule");
 const rows=raw.map((r,i)=>{
  ok(r&&Object.keys(r).every(k=>["start","honestQuality","byzantineQuality","profile"].includes(k))&&Number.isSafeInteger(r.start)&&r.start>=1&&r.start<=horizon&&(i?r.start>raw[i-1].start:r.start===1),"invalid context phase");
  ok(unit(r.honestQuality)&&unit(r.byzantineQuality)&&r.byzantineQuality<=r.honestQuality,"invalid context quality");
  ok(r.profile===null||typeof r.profile==="string"&&r.profile.length>0&&r.profile.length<=128&&(!profiles||Object.hasOwn(profiles,r.profile)),"unknown context profile");
  return Object.freeze({start:r.start,honestQuality:r.honestQuality,byzantineQuality:r.byzantineQuality,profile:r.profile});
 });
 return Object.freeze(rows);
}
export function t3ContextAt(schedule,tick){
 if(schedule===null)return null;
 if(!Number.isSafeInteger(tick)||tick<1)throw new RangeError("invalid tick");
 for(let i=schedule.length-1;i>=0;i--)if(schedule[i].start<=tick)return schedule[i];
 throw new RangeError("no context phase");
}
