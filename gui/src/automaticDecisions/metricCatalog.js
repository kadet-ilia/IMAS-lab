// Shared E2 metric semantics. No policy, stochastic estimator, or CI is defined here.
export const METRIC_CATALOG=Object.freeze(Object.fromEntries([
 ["coverage","Доля автоматических решений","probability","all"],
 ["loss","Ожидаемые потери","cost/request","all"],
 ["miss","Безусловная масса пропусков","probability","all"],
 ["false","Безусловная масса ложных реакций","probability","all"],
 ["true_positive","Безусловная масса правильных реакций","probability","all"],
 ["true_negative","Безусловная масса правильного наблюдения","probability","all"],
 ["correct_auto","Правильная автоматизация","probability","all"],
 ["error_given_auto","Ошибка среди автоматических решений","probability","automatic"],
 ["miss_given_threat","Условная вероятность пропуска","probability","threat"],
 ["false_given_no_threat","Условная вероятность ложной реакции","probability","no_threat"],
 ["escalation","Передача оператору","probability","all"],
 ["violation","Масса нарушений условного риска","probability","all"],
 ["violationGivenAuto","Нарушения риска среди автоматических решений","probability","automatic"]
].map(([id,label,unit,denominator])=>[id,Object.freeze({id,label,unit,denominator})])));
export const METRIC_ALIASES=Object.freeze({fn:"miss_given_threat",fp:"false_given_no_threat",correctAuto:"correct_auto",autoError:"error_given_auto"});
export function conditionalRatio(n,d){
 return Number.isFinite(n)&&Number.isFinite(d)&&d>0?n/d:null;
}
// Distinct legacy paths are intentional: sensitivity clips the fallback;
// robustness uses the raw residual, including roundoff, for regression parity.
export function correctAutomation(row,mode="components"){
 if(!["components","clippedResidual","rawResidual"].includes(mode))throw Error("Unknown correct automation mode");
 const finite=Number.isFinite;
 if(mode!=="rawResidual"&&finite(row.true_positive)&&finite(row.true_negative))return row.true_positive+row.true_negative;
 if(mode==="components"||![row.coverage,row.miss,row.false].every(finite))return null;
 const residual=row.coverage-row.miss-row.false;
 return mode==="clippedResidual"?Math.max(0,residual):residual;
}
export function binaryConditionalMetrics(row,prior){
 const error=Number.isFinite(row.miss)&&Number.isFinite(row.false)?row.miss+row.false:null;
 return {fn:conditionalRatio(row.miss,prior),fp:conditionalRatio(row.false,1-prior),autoError:conditionalRatio(error,row.coverage)};
}
export function deriveArticleMetrics(row){
 if(!["coverage","miss","false","true_positive","true_negative","threat_prior"].every(k=>Number.isFinite(row[k])))return row;
 const {fn,fp,autoError}=binaryConditionalMetrics(row,row.threat_prior);
 return {...row,escalation:Math.max(0,1-row.coverage),correct_auto:correctAutomation(row),error_given_auto:autoError,miss_given_threat:fn,false_given_no_threat:fp};
}
// Separate validation helper; never silently repairs historic masses or converts
// unavailable quantities to zero. Appropriate only for a complete binary ledger.
export function checkBinaryMasses(row,tolerance=1e-10){
 if(!Number.isFinite(tolerance)||tolerance<0)throw Error("Invalid tolerance");
 const keys=["coverage","miss","false","true_positive","true_negative","threat_prior"];
 const missing=keys.filter(k=>!Number.isFinite(row[k]));
 if(missing.length)return {status:"unknown",missing,failed:[]};
 const failed=keys.filter(k=>row[k]<-tolerance||row[k]>1+tolerance);
 if(Math.abs(row.coverage-(row.miss+row.false+row.true_positive+row.true_negative))>tolerance)failed.push("coverage_balance");
 if(row.miss+row.true_positive>row.threat_prior+tolerance)failed.push("threat_mass");
 if(row.false+row.true_negative>1-row.threat_prior+tolerance)failed.push("benign_mass");
 return {status:failed.length?"fail":"pass",missing,failed};
}
