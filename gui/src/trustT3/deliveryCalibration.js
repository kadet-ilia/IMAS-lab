// Offline, independent calibration of a delivery-contrast allowance.
// Only a bound on the calibration population mean is learned. To use it
// as a conditional bound online, an independently justified transfer
// assumption is required; validation does not prove that assumption.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
export const T3_DELIVERY_CALIBRATION_VERSION="t3-delivery-calibration-0.15.0";
export function calibrateDeliveryContrastT3({scope,training,validation,calibrationRisk=.005,familySize=1,transferAllowance=0}={}){
 ok(id(scope)&&Array.isArray(training)&&training.length>0&&Array.isArray(validation)&&validation.length>0&&calibrationRisk>0&&calibrationRisk<1&&Number.isSafeInteger(familySize)&&familySize>0&&unit(transferAllowance),"invalid calibration design");
 const ids=new Set();
 const read=rows=>Array.from(rows,r=>{
  ok(r&&id(r.id)&&!ids.has(r.id)&&(r.contrast===null||Number.isFinite(r.contrast)&&r.contrast>=-1&&r.contrast<=1),"invalid or overlapping independent unit");
  ids.add(r.id);return r.contrast;
 });
 const train=read(training),hold=read(validation),delta=calibrationRisk/familySize;
 ok(delta>0,"risk allocation underflow");
 const meanUpper=a=>a.reduce((s,x)=>s+(x??1),0)/a.length;
 const mu=meanUpper(train),radius=Math.sqrt(2*Math.log(1/delta)/train.length),allowance=Math.min(1,Math.max(0,mu+radius+transferAllowance));
 const validationMeanUpper=meanUpper(hold),validationLower=Math.max(-1,hold.reduce((s,x)=>s+(x??-1),0)/hold.length-Math.sqrt(2*Math.log(1/delta)/hold.length));
 return Object.freeze({version:T3_DELIVERY_CALIBRATION_VERSION,scope,trainingUnits:train.length,validationUnits:hold.length,trainingMissing:train.filter(x=>x===null).length,validationMissing:hold.filter(x=>x===null).length,trainingMeanUpper:mu,radius,calibrationRisk,delta,familySize,transferAllowance,allowance,validationMeanUpper,validationLower,validationDiagnostic:validationLower>allowance?"contradiction":"not_refuted",conditionalTransferEstablished:false,operationalAuthorization:false,scopeLimit:"independent bounded calibration units; online conditional contrast requires separate transfer assumption; holdout diagnostic only"});
}
