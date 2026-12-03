/**
 * UP-13: verifiable 2-level six-factor design and replication-level uncertainty.
 * Contrasts are calculated from run-level data and retain unestimable outcomes
 * as null. Normal intervals quantify within-cell simulation variation only.
 */
export const FACTORIAL_AUDIT_VERSION="factorial-audit-1.1";
const Z95=1.959963984540054;
const finite=x=>typeof x==="number"&&Number.isFinite(x);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const columnsFor=x=>[1,...x,...x.flatMap((v,i)=>x.slice(i+1).map(other=>v*other))];
export function auditFactorialDesign(factors,ranges,designs){
 if(!Array.isArray(factors)||factors.length!==6||!Array.isArray(designs)||![32,64].includes(designs.length))
  throw Error("Факторный план: требуется шесть факторов и 32 либо 64 уникальных точки");
 for(const f of factors){
  const levels=ranges?.[f];
  if(!Array.isArray(levels)||levels.length!==2||!levels.every(finite)||levels[0]>=levels[1])
   throw Error("Фактор "+f+": нижний уровень должен быть меньше верхнего");
 }
 const unique=new Set(),columns=[];
 for(const point of designs){
  const x=point.coded;
  if(!Array.isArray(x)||x.length!==6||x.some(v=>v!==1&&v!==-1))
   throw Error("Факторный план: недопустимый код уровня");
  const key=x.join(",");
  if(unique.has(key))throw Error("Факторный план: повтор точки "+key);
  unique.add(key);
  for(let j=0;j<6;j++){
   const f=factors[j],expected=ranges[f][x[j]===1?1:0];
   if(point.values?.[f]!==expected)
    throw Error("Фактор "+f+": фактический уровень не соответствует коду точки");
   // Effective levels must remain different after integer rounding.
   if(f!=="attack_intensity_multiplier"&&finite(point.settings?.[f])){
    const actual=point.settings[f];
    const intended=["n_byzantine","trust_window_steps"].includes(f)?Math.round(expected):expected;
    if(actual!==intended)throw Error("Фактор "+f+": уровень изменён после формирования плана");
   }
  }
  columns.push(columnsFor(x));
 }
 for(const f of factors){
  const levels=ranges[f];
  if(["n_byzantine","trust_window_steps"].includes(f)&&Math.round(levels[0])===Math.round(levels[1]))
   throw Error("Фактор "+f+": уровни совпадают после округления");
 }
 const n=designs.length,cols=columns[0].length; // 1 + 6 main + 15 pairwise.
 if(cols!==22)throw Error("Факторный план: неверное число столбцов модели");
 for(let j=0;j<cols;j++)for(let k=0;k<=j;k++){
  const dot=columns.reduce((sum,row)=>sum+row[j]*row[k],0);
  if(dot!==(j===k?n:0))throw Error("Факторный план: неортогональные столбцы "+j+","+k);
 }
 const relation=designs.length===32?"I=ABCDEF":"none";
 if(relation!=="none"&&designs.some(d=>d.coded.reduce((a,b)=>a*b,1)!==1))
  throw Error("Факторный план: нарушено определяющее соотношение I=ABCDEF");
 return {valid:true,points:n,columns:cols,rank:cols,orthogonal:true,
  definingRelation:relation,
  inferenceLimit:relation==="none"?
   "Полный план: дисперсия учитывает вариацию прогонов внутри точек.":
   "План разрешения VI: главные эффекты смешаны с эффектами порядка 5, парные — с эффектами порядка 4.",
  uncertaintyLimit:"Нормальный интервал предполагает независимые прогоны внутри ячеек и не отражает ошибку модели или смешение высших взаимодействий."};
}
function sampleVariance(a){
 if(a.every(x=>x===a[0]))return 0;
 const m=mean(a);return a.reduce((sum,v)=>sum+(v-m)**2,0)/(a.length-1);
}
export function estimateFactorialContrasts(designs,rawRows,metrics,method="proposed_robust"){
 const byCell=new Map();
 for(const row of rawRows)if(row.method===method){
  if(!byCell.has(row.design_index))byCell.set(row.design_index,[]);
  byCell.get(row.design_index).push(row);
 }
 const terms=[];
 for(let j=0;j<6;j++)terms.push({factorIndex:[j],metricFactor:j});
 for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)terms.push({factorIndex:[i,j],metricFactor:[i,j]});
 const effects=[],interactions=[],n=designs.length;
 for(const metric of metrics){
  const cells=designs.map(point=>{
   const vals=(byCell.get(point.index)||[]).map(x=>x[metric]).filter(finite);
   return {point,count:vals.length,mean:vals.length?mean(vals):null,
    varianceOfMean:vals.length>=2?sampleVariance(vals)/vals.length:null};
  });
  const missing=cells.filter(x=>!x.count).length;
  const valid=cells.filter(x=>x.count>0);
  const replicateCount=valid.reduce((s,x)=>s+x.count,0);
  const minReplicates=valid.length?Math.min(...valid.map(x=>x.count)):0;
  const replicated=!missing&&valid.every(x=>x.count>=2);
  const withinVariance=replicated?valid.reduce((s,x)=>s+x.varianceOfMean,0):null;
  const standardError=replicated?Math.sqrt(withinVariance)*2/n:null;
  // Welch-Satterthwaite df for independent cell means with equal absolute
  // contrast coefficients. Zero cell variances contribute zero to both sums.
  const dfDen=replicated?valid.reduce((s,x)=>s+x.varianceOfMean**2/(x.count-1),0):null;
  const welch_df=dfDen>0?withinVariance**2/dfDen:null;
  for(const term of terms){
   const positive=[],negative=[];
   for(const cell of valid){
    const sign=term.factorIndex.reduce((p,j)=>p*cell.point.coded[j],1);
    (sign===1?positive:negative).push(cell.mean);
   }
   const estimable=!missing&&positive.length===n/2&&negative.length===n/2;
   const effect=estimable?mean(positive)-mean(negative):null;
   const se=estimable?standardError:null;
   const meta={metric,estimable,effect,ci95_low:se!==null?effect-Z95*se:null,ci95_high:se!==null?effect+Z95*se:null,
    standard_error:se,welch_df:estimable?welch_df:null,replicates_total:replicateCount,
    min_replicates_per_cell:minReplicates,missing_cells:missing,design_points:n,
    intervalMethod:se===null?null:"independent-cell-normal-approx-95",
    uncertaintyLimit:"Оценка стохастической вариации независимых прогонов внутри ячеек; без поправки на множественность и смешение высших взаимодействий."};
   if(term.factorIndex.length===1)effects.push({...meta,factorIndex:term.metricFactor});
   else interactions.push({...meta,factorIndices:term.metricFactor,absolute_effect:finite(effect)?Math.abs(effect):null});
  }
 }
 return {effects,interactions};
}
