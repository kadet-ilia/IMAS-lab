// Bounded symbolic dictionary and sparse forward regression. No eval or
// dynamically executable formulas. All feature selection is discovery-only.
const sum=a=>a.reduce((s,v)=>s+v,0),mean=a=>sum(a)/a.length;
const number=Number.isFinite,scalar=v=>number(v)||typeof v==="string"||typeof v==="boolean";
const code=t=>JSON.stringify(t);
function context(rows,axes){
 return axes.map(k=>{
  const v=rows.map(r=>r.factors[k]);
  if(v.every(number)){
   const center=mean(v),scale=Math.max(1e-12,...v.map(x=>Math.abs(x-center)));
   return {factor:k,type:"numeric",center,scale};
  }
  if(!v.every(x=>scalar(x)&&typeof x===typeof v[0]))throw Error("Неоднородный тип фактора");
  return {factor:k,type:"categorical",levels:[...new Set(v)].sort((a,b)=>String(a).localeCompare(String(b)))};
 });
}
const unary=["z","square","cube","abs","tanh","log1pSquare","reciprocal"];
function evaluateTerm(t,ctx,row){
 if(t.op==="constant")return 1;
 if(t.op==="product")return evaluateTerm(t.a,ctx,row)*evaluateTerm(t.b,ctx,row);
 const c=ctx[t.i],v=row.factors[c.factor];
 if(t.op==="indicator")return +(v===t.level);
 const z=(v-c.center)/c.scale;
 switch(t.op){
  case "z":return z;case "square":return z*z;case "cube":return z*z*z;case "abs":return Math.abs(z);
  case "tanh":return Math.tanh(z);case "log1pSquare":return Math.log1p(z*z);case "reciprocal":return 1/(1+z*z);
  default:throw Error("Неизвестный символ");
 }
}
function dictionary(ctx){
 const simple=ctx.map((c,i)=>c.type==="numeric"?unary.map(op=>({op,i})):c.levels.slice(1).map(level=>({op:"indicator",i,level})));
 const out=simple.flat();
 // Pair interactions between first-order numeric and categorical terms.
 const first=simple.map(a=>a.filter(t=>t.op==="z"||t.op==="indicator"));
 for(let i=0;i<first.length;i++)for(let j=i+1;j<first.length;j++)for(const a of first[i])for(const b of first[j])out.push({op:"product",a,b});
 return out;
}
function fit(rows,ctx,terms){
 const n=terms.length,A=Array.from({length:n},()=>Array(n+1).fill(0));
 for(const r of rows){
  const x=terms.map(t=>evaluateTerm(t,ctx,r));if(x.some(v=>!number(v)))throw Error("Неконечный базис");
  for(let i=0;i<n;i++){A[i][n]+=x[i]*r.gain;for(let j=0;j<n;j++)A[i][j]+=x[i]*x[j];}
 }
 for(let i=1;i<n;i++)A[i][i]+=1e-8*rows.length;
 for(let j=0;j<n;j++){
  let p=j;for(let i=j+1;i<n;i++)if(Math.abs(A[i][j])>Math.abs(A[p][j]))p=i;
  [A[j],A[p]]=[A[p],A[j]];const q=A[j][j];if(Math.abs(q)<1e-14)return null;
  A[j]=A[j].map(v=>v/q);
  for(let i=0;i<n;i++)if(i!==j){const q=A[i][j];A[i]=A[i].map((v,k)=>v-q*A[j][k]);}
 }
 return {context:ctx,terms,coefficients:A.map(a=>a[n])};
}
export function predictSymbolic(model,row){return sum(model.terms.map((t,i)=>model.coefficients[i]*evaluateTerm(t,model.context,row)));}
export function symbolicMetrics(model,rows){
 if(!rows.length)return {N:0,rmse:null,mae:null,r2:null};
 const e=rows.map(r=>predictSymbolic(model,r)-r.gain),m=mean(rows.map(r=>r.gain)),sse=sum(e.map(v=>v*v)),sst=sum(rows.map(r=>(r.gain-m)**2));
 if(!number(sse))return {N:rows.length,rmse:null,mae:null,r2:null};
 return {N:rows.length,rmse:Math.sqrt(sse/rows.length),mae:mean(e.map(Math.abs)),r2:sst>0?1-sse/sst:null};
}
export function fitSymbolic(discovery,axes,{maxTerms=5}={}){
 if(discovery.length<20)return null;
 const n=Math.floor(7*discovery.length/10),train=discovery.slice(0,n),valid=discovery.slice(n),ctx=context(train,axes),dict=dictionary(ctx);
 let terms=[{op:"constant"}],best=fit(train,ctx,terms),score=symbolicMetrics(best,valid).rmse,examined=1;
 const history=[{terms:1,rmse:score}],cap=Math.min(maxTerms,Math.floor(n/3));
 for(let k=1;k<cap;k++){
  let next=null,nextScore=Infinity;
  for(const t of dict){
   if(terms.some(a=>code(a)===code(t)))continue;
   const candidate=fit(train,ctx,terms.concat(t));examined++;if(!candidate)continue;
   const q=symbolicMetrics(candidate,train).rmse;
   // Forward step uses inner training only.
   if(q!==null&&q<nextScore){next=candidate;nextScore=q;}
  }
  if(!next)break;terms=next.terms;
  const rmse=symbolicMetrics(next,valid).rmse;history.push({terms:terms.length,rmse});
  if(rmse!==null&&rmse<score-Math.max(1e-10,score*.002)){best=next;score=rmse;}
 }
 // Keep original inner-training normalization and symbol set, refit only coefficients.
 const model=fit(discovery,ctx,best.terms);
 return {model,examined,history,discovery:symbolicMetrics(model,discovery),scope:"Разреженная регрессия в фиксированном словаре функций, не универсальная аналитическая закономерность. Выбор базиса по внутренним поисковым блокам."};
}
export function symbolicFormula(model){
 const show=t=>{
  if(t.op==="constant")return "1";
  if(t.op==="product")return "("+show(t.a)+")·("+show(t.b)+")";
  const c=model.context[t.i],z="z("+c.factor+")";
  if(t.op==="indicator")return "1["+c.factor+"="+JSON.stringify(t.level)+"]";
  return ({z,square:z+"²",cube:z+"³",abs:"|"+z+"|",tanh:"tanh("+z+")",log1pSquare:"ln(1+"+z+"²)",reciprocal:"1/(1+"+z+"²)"})[t.op];
 };
 return model.terms.map((t,i)=>model.coefficients[i].toPrecision(6)+"·"+show(t)).join(" + ");
}
