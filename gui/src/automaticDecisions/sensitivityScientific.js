// E2 A2 P0 audit: presentation/aggregation semantics, not an operational certificate.
const finite=Number.isFinite;
export const SENSITIVITY_AUDIT_VERSION="a2-scientific-p0-2";
export const SENSITIVITY_UNITS=Object.freeze({
 loss:"усл. ед. / запрос",upperRisk:"усл. ед. / запрос",
 coverage:"%",fn:"%",fp:"%",correctAuto:"%",autoError:"%",violation:"%",tight:"%"
});
export const isProbabilityMetric=k=>SENSITIVITY_UNITS[k]==="%";
export const finiteMean=values=>values.length&&values.every(finite)?values.reduce((s,v)=>s+v,0)/values.length:null;
export function maxAbsFinite(values){
 const a=values.filter(finite);return a.length?Math.max(...a.map(Math.abs)):null;
}
export function metricComplete(row,metric){
 if(!row?.complete||!finite(row[metric]))return false;
 // Historical diagnostic rows without counts retain their original contract.
 if(row.plannedReps==null&&row[metric+"N"]==null)return true;
 return Number.isInteger(row.plannedReps)&&row.plannedReps>0&&row[metric+"N"]===row.plannedReps;
}
export function validLimits(l){
 return !!l&&["coverage","loss","fn","fp"].every(k=>finite(l[k])&&l[k]>=0&&(k==="loss"||l[k]<=1));
}
export function uniqueRepeatIds(records,expected){
 if(!Number.isInteger(expected)||expected<1||records.length!==expected)return false;
 const ids=records.map(r=>r.unit?.rep);
 return ids.every((v)=>Number.isInteger(v)&&v>=0&&v<expected)&&new Set(ids).size===expected;
}
export function certificateScope(rows){
 if(!rows.length)return "not_evaluated";
 const kinds=new Set(rows.map(r=>r.certificateScope??"not_claimed"));
 return kinds.size===1?[...kinds][0]:"mixed_scope";
}
// Non-overlapping marginal intervals are a conservative descriptive diagnostic,
// not a simultaneous rank-confidence procedure and not a statistical test.
export function rankDiagnostic(rows,key,expectedFactors,seriesComplete){
 const factors=new Set(expectedFactors);
 if(!seriesComplete||factors.size<2||rows.length!==factors.size||
    new Set(rows.map(r=>r.factor)).size!==factors.size||
    rows.some(r=>!factors.has(r.factor)||!r.complete||!finite(r[key])))return {status:"incomplete_or_undefined",leader:null};
 const sorted=rows.slice().sort((a,b)=>b[key]-a[key]);
 if(rows.some(r=>r.diagnostic!=="diagnostic_pass"||!finite(r[key+"Low"])||!finite(r[key+"High"])||r[key+"Low"]>r[key+"High"]||r[key]<-1e-10||r[key]>1+1e-10))return {status:"exploratory",leader:null};
 const a=sorted[0];
 return sorted.slice(1).every(r=>a[key+"Low"]>r[key+"High"])?{status:"separated_pointwise",leader:a.factor}:{status:"not_separated",leader:null};
}
export function plannedBlockCoverage(records,planned,key){
 const expected=new Set(planned.map(key)),seen=new Set();
 for(const r of records){const k=key(r.unit);if(!expected.has(k)||seen.has(k))return false;seen.add(k);}
 return seen.size===expected.size&&expected.size===planned.length;
}
