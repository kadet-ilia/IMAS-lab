// E2.48: finite common-law joint scheduling, exact expectations, M15 gates.
// Time is discrete; the state of each job is static. Only query outcomes are
// observed by the dispatcher. Law uncertainty is fixed over the whole cohort.
import {select} from "./extendedModel.js";
import {technicalAllowed,SAFE_DEFAULTS} from "./safeDecision.js";
const seq=n=>Array.from({length:n},(_,i)=>i),sum=a=>a.reduce((s,v)=>s+v,0),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h,real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
const EPS=1e-10;
const sampleLaw=(u0,u1,drop,fn,fp,success)=>({u0,u1,drop0:drop,drop1:drop,operators:[{fn,fp,success,cost:.15},{fn:fn/2,fp:fp/2,success,cost:.25}]});
export const JQ_DEFAULTS={jqHorizon:4,jqBudget:2,jqQueue:2,jqQueryCost:.04,jqStaffCost:.3,jqPenalty:4,jqMaxNodes:50000,jqExact:true,jqEndFN:.1,jqEndFP:.1,jqJobs:JSON.stringify([{arrival:0,deadline:2,p:[.3,.4]},{arrival:0,deadline:3,p:[.7,.8]},{arrival:1,deadline:4,p:[.5,.6]}],null,2),jqLaws:JSON.stringify([sampleLaw(.1,.9,.05,.04,.05,.95),sampleLaw(.2,.8,.15,.1,.1,.85)],null,2),jqCalendar:""};
const parse=(a,label)=>{try{return typeof a==="string"?JSON.parse(a):a;}catch{throw Error("E2.48: некорректный JSON "+label);}};
export function validateJointRobust(raw){
 const c={...SAFE_DEFAULTS,...JQ_DEFAULTS,...raw},H=c.jqHorizon,J=parse(c.jqJobs,"заявок"),L=parse(c.jqLaws,"законов");
 if(!int(H,1,6)||!int(c.jqBudget,0,6)||!int(c.jqQueue,0,3)||!int(c.jqMaxNodes,1000,250000)||![c.jqQueryCost,c.jqStaffCost,c.jqPenalty,c.queueWaitCost,c.failureCost,c.safetyRisk,c.safeRiskCap,c.riskLimit].every(v=>real(v,0,1000))||![c.safeFN,c.safeFP,c.jqEndFN,c.jqEndFP,c.requiredCoverage,c.failureLimit].every(v=>real(v,0,1))||!int(c.safeMinDelivered,0,1)||typeof c.jqExact!=="boolean"||typeof c.safeAction0!=="boolean"||typeof c.safeAction1!=="boolean"||!real(c.d,0,c.f)||c.d>=c.f||c.d>=c.b||!real(c.f,1e-8,1000)||!real(c.b,1e-8,1000)||!real(c.c,0,1000))throw Error("E2.48: некорректные пределы риска, ресурсы или цены");
 if(!Array.isArray(J)||!int(J.length,1,3)||J.some(j=>!int(j.arrival,0,H-1)||!int(j.deadline,j.arrival+1,H)||!Array.isArray(j.p)||j.p.length!==2||j.p.some(p=>!real(p,1e-8,1-1e-8))))throw Error("E2.48: 1–3 заявки, arrival < deadline ≤ H, два prior строго между 0 и 1");
 if(!Array.isArray(L)||L.length!==2||L.some(l=>![l.u0,l.u1,l.drop0,l.drop1].every(v=>real(v,0,1))||!Array.isArray(l.operators)||l.operators.length!==2||l.operators.some(o=>![o.fn,o.fp,o.success].every(v=>real(v,0,1))||!real(o.cost,0,1000))))throw Error("E2.48: два закона; два оператора в каждом; u0,u1,drop0,drop1,fn,fp,success в [0,1]");
 const cal=c.jqCalendar===""||c.jqCalendar===null?seq(H).map(()=>[true,true,true]):parse(c.jqCalendar,"календаря");
 if(!Array.isArray(cal)||cal.length!==H||cal.some(a=>!Array.isArray(a)||a.length!==3||a.some(v=>typeof v!=="boolean")))throw Error("E2.48: H строк [канал, оператор, резерв], булевы значения");
 return {...c,jqJobs:JSON.stringify(J),jqLaws:JSON.stringify(L),jqCalendar:JSON.stringify(cal),jobs:J,laws:L,calendar:cal};
}
export const JQ_METRICS=["loss","decisionLoss","queryCost","serviceCost","waitLoss","failureCost","staffCost","coverage","autoMiss","autoFalse","miss","false","failed","deadlineFail","rejected","serviceFail","queries","services","waitTicks","completed"];
const zero=()=>seq(JQ_METRICS.length).map(()=>0),ix=Object.fromEntries(JQ_METRICS.map((k,i)=>[k,i])),put=(v,k,x)=>v[ix[k]]+=x;
const key=s=>[s.t,s.b,s.o.join(""),s.done].join("|");
function context(c,reserve){
 const N=c.jobs.length,all=(1<<N)-1,root={t:0,b:c.jqBudget,o:seq(N).map(()=>0),done:0},threat=seq(2).map(k=>sum(c.jobs.map(j=>j.p[k]))),normal=threat.map(v=>N-v);
 // Index 0 = unqueried; 1,2,3 = observed 0,1,missing.
 const E=c.laws.map(l=>[[1,(1-l.drop0)*(1-l.u0),(1-l.drop0)*l.u0,l.drop0],[1,(1-l.drop1)*(1-l.u1),(1-l.drop1)*l.u1,l.drop1]]);
 const obs=seq(2).map(k=>c.jobs.map(j=>seq(4).map(y=>{const p=j.p[k],a=(1-p)*E[k][0][y],b=p*E[k][1][y];return {mass:a+b,p:a+b>0?b/(a+b):p};})));
 const info=s=>{const q=seq(2).map(k=>s.o.reduce((v,y,j)=>v*obs[k][j][y].mass,1)),p=seq(2).map(k=>s.o.map((y,j)=>obs[k][j][y].p));return {q,p};};
 function safe(s,I,j){
  const pp=I.p.map((p,k)=>p[j]).filter((_,k)=>I.q[k]>0),a=pp.length?select({...c,c:Math.min(c.c,c.safetyRisk,c.safeRiskCap)},Math.min(...pp),Math.max(...pp)):2;
  return technicalAllowed(c,a,+(s.o[j]===1||s.o[j]===2))?a:2;
 }
 function actions(s,I){
  if(s.done===all)return [];
  if(s.t>c.jqHorizon)throw Error("Незавершённая когорта после дедлайна");
  const cal=c.calendar[s.t]??[false,false,false],F=[],active=seq(N).filter(j=>!(s.done>>j&1)&&c.jobs[j].arrival<=s.t);
  function rec(j,a,q,op,hold){
   if(j===N){F.push(a);return;}
   if(!active.includes(j)){rec(j+1,[...a,-1],q,op,hold);return;}
   const act=safe(s,I,j),due=s.t>=c.jobs[j].deadline;
   if(act!==2)rec(j+1,[...a,act===0?0:1],q,op,hold);
   if(due){rec(j+1,[...a,5],q,op,hold);return;}
   rec(j+1,[...a,5],q,op,hold);
   if(hold<c.jqQueue)rec(j+1,[...a,4],q,op,hold+1);
   if(cal[0]&&s.b>0&&!q&&s.o[j]===0)rec(j+1,[...a,2],1,op,hold);
   for(let k=0;k<2;k++)if((k===0||reserve)&&cal[k+1]&&!(op>>k&1))rec(j+1,[...a,6+k],q,op|1<<k,hold);
  }
  rec(0,[],0,0,0);return F;
 }
 function edge(s,I,a){
  const v=seq(2).map(zero);let done=s.done,asked=-1;
  for(let j=0;j<N;j++){
   const ac=a[j];if(ac<0)continue;
   if(ac===2)asked=j;
   if(ac!==2&&ac!==4)done|=1<<j;
   for(let k=0;k<2;k++){
    const m=v[k],p=I.p[k][j],due=s.t>=c.jobs[j].deadline;
    if(ac===0||ac===1){
     const miss=ac===0?p:0,fp=ac===1?1-p:0;put(m,"decisionLoss",c.b*miss+c.f*fp+(ac===1?c.d*p:0));put(m,"coverage",1);put(m,"autoMiss",miss);put(m,"autoFalse",fp);put(m,"miss",miss);put(m,"false",fp);put(m,"completed",1);
    }else if(ac===5){
     put(m,"decisionLoss",c.b*p);put(m,"failureCost",c.failureCost);put(m,"miss",p);put(m,"failed",1);put(m,due?"deadlineFail":"rejected",1);put(m,"completed",1);
    }else if(ac===2||ac===4){
     put(m,"waitTicks",1);put(m,"waitLoss",c.queueWaitCost);if(ac===2){put(m,"queries",1);put(m,"queryCost",c.jqQueryCost);}
    }else{
     const o=c.laws[k].operators[ac-6],fail=1-o.success,miss=p*(fail+o.success*o.fn),fp=(1-p)*o.success*o.fp;
     put(m,"decisionLoss",c.b*miss+c.f*fp+c.d*p*o.success*(1-o.fn));put(m,"miss",miss);put(m,"false",fp);put(m,"failed",fail);put(m,"serviceFail",fail);put(m,"failureCost",fail*c.failureCost);put(m,"serviceCost",o.cost);put(m,"services",1);put(m,"waitTicks",1);put(m,"waitLoss",c.queueWaitCost);put(m,"completed",1);
    }
    m[ix.loss]=sum(["decisionLoss","queryCost","serviceCost","waitLoss","failureCost","staffCost"].map(k=>m[ix[k]]));
   }
  }
  const next={t:s.t+1,b:s.b- +(asked>=0),o:s.o.slice(),done};
  const kids=asked<0?[{s:next,prob:[1,1]}]:[1,2,3].map(y=>({s:{...next,o:next.o.map((v,j)=>j===asked?y:v)},prob:seq(2).map(k=>obs[k][asked][y].mass)})).filter(v=>v.prob.some((p,k)=>p*I.q[k]>0));
  return {v,kids};
 }
 function terminal(s){return s.done===all;}
 return {root,info,actions,edge,terminal,threat,normal,N,reserve,key};
}
function weightedValue(c,C,v,k,penalty){
 return v[ix.loss]+penalty*(v[ix.autoMiss]/C.threat[k]+v[ix.autoFalse]/C.normal[k]+v[ix.miss]/C.threat[k]+v[ix.false]/C.normal[k]+v[ix.failed]/C.N-v[ix.coverage]/C.N);
}
function solve(c,C,mode,w=[.5,.5],penalty=0){
 const memo=new Map();let states=0,transitions=0;
 function rec(s){
  if(C.terminal(s))return {v:[zero(),zero()],value:0,a:null};
  const id=key(s);if(memo.has(id))return memo.get(id);
  if(++states>c.jqMaxNodes)throw Error("E2.48: исчерпан бюджет состояний; уменьшите горизонт или число заявок");
  const I=C.info(s),acts=C.actions(s,I),weights=I.q.map((v,k)=>v*w[k]);let W=sum(weights);if(W<=0){weights.splice(0,2,...I.q);W=sum(weights);}
  let best=null,rank=null;
  for(const a of acts){
   const e=C.edge(s,I,a),v=e.v.map(z=>z.slice());let rect=seq(2).map(k=>weightedValue(c,C,e.v[k],k,penalty));
   for(const z of e.kids){const r=rec(z.s);transitions++;for(let k=0;k<2;k++){v[k]=v[k].map((x,j)=>x+z.prob[k]*r.v[k][j]);rect[k]+=z.prob[k]*r.value;}}
   let value=mode==="rect"?Math.max(...rect.filter((_,k)=>I.q[k]>0)):dot(weights,v.map((z,k)=>weightedValue(c,C,z,k,penalty)))/W;
   // Fixed EDF comparator: safe auto, available base/reserve service,
   // one query, hold, reject. No lookahead/hidden truth in action ranking.
   let rnk=null;
   if(mode==="edf"){const order=seq(C.N).sort((i,j)=>c.jobs[i].deadline-c.jobs[j].deadline||c.jobs[i].arrival-c.jobs[j].arrival||i-j),r={0:0,1:0,6:1,7:2,2:3,4:4,5:5,"-1":0};rnk=order.map(j=>r[a[j]]).join("");}
   if(!best||(mode==="edf"?rnk<rank:value<best.value-1e-12)){best={v,value,a};rank=rnk;}
  }
  if(!best)throw Error("E2.48: пустое пространство действий");memo.set(id,best);return best;
 }
 const r=rec(C.root),plan={},visited=new Set();
 function collect(s){if(C.terminal(s)||visited.has(key(s)))return;visited.add(key(s));const q=memo.get(key(s));plan[key(s)]=q.a;C.edge(s,C.info(s),q.a).kids.forEach(v=>collect(v.s));}
 collect(C.root);
 const staff=C.reserve?c.jqStaffCost:0,vertices=r.v.map((v,k)=>{const a=Object.fromEntries(JQ_METRICS.map((x,j)=>[x,v[j]]));a.staffCost=staff;a.loss+=staff;
  if(Math.abs(a.completed-C.N)>1e-8&&C.info(C.root).q[k]>0)throw Error("E2.48: неполный учёт когорты");
  const norm={...a};for(const x of JQ_METRICS)norm[x]/=C.N;
  return {...norm,fn:a.miss/C.threat[k],fp:a.false/C.normal[k],autoFN:a.autoMiss/C.threat[k],autoFP:a.autoFalse/C.normal[k]};
 });
 return {mode,w,penalty,reserve:C.reserve,states,transitions,plan,vertices,value:(r.value+staff)/C.N};
}
// Exact small deterministic constrained frontier; component dominance
// holds after addition and nonnegative branch probability multiplication.
// Use path-specific trees to allow history-dependent continuation.
function exactJointFront(c,C){
 let nodes=0,comb=0,peak=0;const memo=new Map(),budget=c.jqMaxNodes;
 const dims=["loss","autoMiss","autoFalse","miss","false","failed","coverage"];
 const vec=v=>v.flatMap(a=>dims.map(k=>(k==="coverage"?-1:1)*a[ix[k]]));
 const dom=(a,b)=>a.every((x,i)=>x<=b[i]);
 function add(F,z){if(++comb>budget*20)throw Error("front_budget");const w=vec(z.v);if(F.some(a=>dom(a.w,w)))return;for(let i=F.length-1;i>=0;i--)if(dom(w,F[i].w))F.splice(i,1);if(F.length>=1024)throw Error("front_budget");F.push({...z,w});peak=Math.max(peak,F.length);}
 function rec(s){
  if(C.terminal(s))return [{v:[zero(),zero()],tree:null}];
  const id=key(s);if(memo.has(id))return memo.get(id);if(++nodes>budget)throw Error("front_budget");
  const I=C.info(s),F=[];
  for(const a of C.actions(s,I)){
   const e=C.edge(s,I,a);let G=[{v:e.v,tree:{a,children:[]}}];
   for(const z of e.kids){const H=[];for(const x of G)for(const y of rec(z.s))add(H,{v:x.v.map((r,k)=>r.map((v,j)=>v+z.prob[k]*y.v[k][j])),tree:{a,children:[...x.tree.children,y.tree]}});G=H;}
   for(const z of G)add(F,z);
  }
  memo.set(id,F);return F;
 }
 try{
  const F=rec(C.root),staff=C.reserve?c.jqStaffCost:0;
  const P=F.map(({v,tree})=>{const vertices=v.map((a,k)=>{const z=Object.fromEntries(JQ_METRICS.map((x,j)=>[x,a[j]/C.N]));z.staffCost=staff/C.N;z.loss+=staff/C.N;return {...z,fn:a[ix.miss]/C.threat[k],fp:a[ix.false]/C.normal[k],autoFN:a[ix.autoMiss]/C.threat[k],autoFP:a[ix.autoFalse]/C.normal[k]};});return {name:(C.reserve?"reserve/":"base/")+"exact_M15",reserve:C.reserve,mode:"exact",vertices,tree,states:nodes,transitions:comb};});
  const rows=P.map(p=>row(c,p)),best=rows.reduce((i,v,j)=>v.upperRisk<rows[i].upperRisk?j:i,0),feasible=rows.map((v,i)=>v.feasible?i:-1).filter(i=>i>=0),selected=feasible.length?feasible.reduce((i,j)=>rows[j].upperRisk<rows[i].upperRisk?j:i):null;
  return {status:"exact",nodes,combinations:comb,peak,front:F.length,lower:rows[best].upperRisk,constrained:selected===null?null:rows[selected].upperRisk,best:{...P[best],name:(C.reserve?"reserve/":"base/")+"exact_risk"},selected:selected===null?null:P[selected]};
 }catch(e){if(e.message!=="front_budget")throw e;return {status:"budget",nodes,combinations:comb,peak};}
}
function row(c,p){
 const v=p.vertices,worst=k=>Math.max(...v.map(a=>a[k])),min=k=>Math.min(...v.map(a=>a[k])),mean=k=>sum(v.map(a=>a[k]))/2;
 const gates={autoFN:worst("autoFN")<=c.safeFN+EPS,autoFP:worst("autoFP")<=c.safeFP+EPS,fn:worst("fn")<=c.jqEndFN+EPS,fp:worst("fp")<=c.jqEndFP+EPS,failed:worst("failed")<=c.failureLimit+EPS,coverage:min("coverage")>=c.requiredCoverage-EPS,loss:worst("loss")<=c.riskLimit+EPS};
 return {policy:p.name,reserve:p.reserve,loss:mean("loss"),upperRisk:worst("loss"),coverage:mean("coverage"),coverageLower:min("coverage"),fn:worst("fn"),fp:worst("fp"),autoFN:worst("autoFN"),autoFP:worst("autoFP"),failed:worst("failed"),deadlineFail:worst("deadlineFail"),rejected:worst("rejected"),serviceFail:worst("serviceFail"),queries:mean("queries"),services:mean("services"),waitTicks:mean("waitTicks"),staffCost:mean("staffCost"),states:p.states,feasible:Object.values(gates).every(Boolean),gates};
}
export function robustJointQueue(raw,unit={kind:"robustJoint"}){
 const c=validateJointRobust(raw),policies=[],designs=[];
 for(const reserve of [false,true]){
  const C=context(c,reserve),specs=[["EDF","edf",[.5,.5],0],["rect","rect",[.5,.5],0],["base","scalar",[1,0],0],["stress","scalar",[0,1],0],["mix","scalar",[.5,.5],0],["penalty","scalar",[.5,.5],c.jqPenalty],["penalty_high","scalar",[.5,.5],4*c.jqPenalty]];
  const P=specs.map(([name,mode,w,p])=>({...solve(c,C,mode,w,p),name:(reserve?"reserve/":"base/")+name}));
  const pad=2e-9*Math.max(1,c.b,c.f,c.c,c.failureCost,c.jqStaffCost,c.jqPenalty,c.jqHorizon*c.queueWaitCost);
  let lower=Math.max(0,Math.max(...P.filter(p=>p.mode==="scalar"&&p.penalty===0).map(p=>p.value))-pad);
  // Lagrangian lower bound on constrained loss for each staffing design.
  const g=c.safeFN+c.safeFP+c.jqEndFN+c.jqEndFP+c.failureLimit-c.requiredCoverage;
  let constrainedLower=Math.max(lower,...P.filter(p=>p.mode==="scalar"&&p.penalty>0).map(p=>p.value-p.penalty*g/C.N-pad));
  const exact=c.jqExact&&C.N<=2&&c.jqHorizon<=3?exactJointFront(c,C):{status:"not_requested"};
  if(exact.status==="exact"){lower=Math.max(0,exact.lower-pad);if(exact.constrained!==null)constrainedLower=Math.max(0,exact.constrained-pad);P.push(exact.best);if(exact.selected)P.push(exact.selected);}
  const rows=P.map(p=>row(c,p)),upper=Math.min(...rows.map(p=>p.upperRisk));
  if(lower>upper+1e-8)throw Error("E2.48: нарушена нижняя граница минимакса");
  if(P[1].value+1e-8<rows[1].upperRisk)throw Error("E2.48: прямоугольная верхняя оценка нарушена");
  const admissible=rows.filter(v=>v.feasible),infeasible=exact.status==="exact"&&exact.constrained===null||constrainedLower>c.riskLimit+1e-8;
  if(infeasible&&admissible.length)throw Error("E2.48: несовместимый вывод о недопустимости");
  if(admissible.some(v=>v.upperRisk<constrainedLower-1e-8))throw Error("E2.48: нарушена нижняя граница M15");
  designs.push({reserve,lower,upper,gap:Math.max(0,upper-lower),constrainedLower,pad,rectangularUpper:P[1].value,feasible:admissible.length,provenInfeasible:infeasible,exact:{status:exact.status,nodes:exact.nodes??0,front:exact.front??null,combinations:exact.combinations??0,peak:exact.peak??0,constrained:exact.constrained??null}});policies.push(...P);
 }
 const summary=policies.map(p=>row(c,p)),best=summary.reduce((a,b)=>b.upperRisk<a.upperRisk-EPS?b:a),F=summary.filter(v=>v.feasible),selected=F.length?F.reduce((a,b)=>b.upperRisk<a.upperRisk-EPS?b:a):null,lb=Math.min(...designs.map(v=>v.lower)),possible=designs.filter(v=>!v.provenInfeasible),clb=possible.length?Math.min(...possible.map(v=>v.constrainedLower)):null;
 summary.forEach(v=>{v.selected=selected?.policy===v.policy;v.unconstrained=best.policy===v.policy;});
 const pareto=summary.filter(v=>v.feasible&&!summary.some(u=>u.feasible&&u!==v&&u.upperRisk<=v.upperRisk+EPS&&u.failed<=v.failed+EPS&&u.coverageLower>=v.coverageLower-EPS&&(u.upperRisk<v.upperRisk-EPS||u.failed<v.failed-EPS||u.coverageLower>v.coverageLower+EPS))).map(v=>v.policy);
 return {unit,appliedModel:c,summary,trace:designs,designs,policies,pareto,selected:selected?.policy??null,best:best.policy,lowerBound:lb,upperBound:best.upperRisk,optimalityGap:Math.max(0,best.upperRisk-lb),constrainedLower:clb,constrainedUpper:selected?.upperRisk??null,constrainedGap:selected&&clb!==null?Math.max(0,selected.upperRisk-clb):null,status:selected?"feasible_library":possible.length?"no_feasible_candidate":"proven_infeasible",warning:"E2.48: точная дискретная когорта до 3 заявок; 1 канал, 1 оператор и опциональный резерв; статические классы, фиксированный неизвестный закон на всю когорту. Границы M15 действуют в выпуклой оболочке заданных законов. FN/FP — отношения ожидаемых чисел ошибок и классов; отказ по угрозе включён в FN. Не отсутствие риска в отдельной реализации. Нет гарантии существования допустимой политики вне библиотеки, непрерывновременной глобальной оптимальности или статистической калибровки."};
}
