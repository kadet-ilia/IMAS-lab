// E2.49: defensive multiple importance sampling, separate pilot and final
// sampling, multicriterion finite minimax and sum objectives. All densities
// are relative to R(x,z)=1/2 prod_g p_xg(z_g), on its support.
import {validateExt,lawsExt,calibration,tables,point,select,loss,seedFor,spaceSize,transform,marginal,draw} from "./extendedModel.js";
import {random} from "./kernel.js";
import {boundedIntervals} from "./equalWorkMC.js";
const sum=a=>a.reduce((s,v)=>s+v,0),seq=n=>Array.from({length:n},(_,i)=>i),int=(v,l,h)=>Number.isInteger(v)&&v>=l&&v<=h,real=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
const norm=a=>{const z=sum(a);if(!(z>0)||a.some(v=>!Number.isFinite(v)||v<0))throw Error("E2.49: неверный закон");return a.map(v=>v/z);};
const cdf=a=>{let s=0;const z=a.map(v=>s+=v);z[z.length-1]=1;return z;};
export const MR_DEFAULTS={mrPilot:1000,mrGrid:4,mrTilt:1.5,mrDefensive:.2,mrAudit:false};
export const MR_METRICS=["fn","fp","loss","abstain"];
export const MR_METHODS=["Прямой MC","Баланс классов","Только FN","Только FP","Совместный minimax","Совместная сумма"];
export function validateMultiRare(raw){
 const c=validateExt({...MR_DEFAULTS,...raw});
 if(!["none","drift","mnar","biasedMask","contamination"].includes(c.stress)||c.family!=="l1"||!int(c.mcN,1000,100000)||!int(c.mrPilot,200,Math.floor(c.mcN/2))||!int(c.mrGrid,2,8)||!real(c.mrTilt,0,3)||!real(c.mrDefensive,.1,1)||!real(c.mcAlpha,1e-6,.5)||typeof c.mcExact!=="boolean"||typeof c.mrAudit!=="boolean")throw Error("E2.49: L1, независимые группы; N 1000–100000, пилот 200–N/2, сетка 2–8, наклон 0–3, защитная доля 0,1–1");
 const B=c.groups.length,K=(c.mrGrid+1)*(c.mrGrid+2)/2;
 if(c.mcN*c.reps*B*6>2e7||c.mrPilot*K*c.reps>2e7||c.mcExact&&spaceSize(c)>300000||c.mrAudit&&c.mcN*c.reps*B*6>2e6)throw Error("E2.49: превышен бюджет генераций, пилотного поиска, точного перечисления или аудита");
 return c;
}
export function multiRareModel(c,counts){
 const T=tables(c,counts),laws=lawsExt(c),q=marginal(transform(c,T.G,true),laws.test).map(row=>row.map(norm));
 const alt=q.map((row,x)=>row.map((a,g)=>{
  const w=a.map((p,j)=>{
   const score=Math.log(Math.max(1e-300,q[1-x][g][j]))-Math.log(Math.max(1e-300,p));
   return p*Math.exp(c.mrTilt*Math.max(-8,Math.min(8,score)));
  });
  return norm(w);
 }));
 return {T,q,alt,F:q.map(row=>row.map(cdf)),A:alt.map(row=>row.map(cdf)),L:Math.max(c.b,c.f,c.d,c.c)};
}
export function mixtureGrid(c){
 const F=[],G=c.mrGrid,d=c.mrDefensive;
 for(let i=0;i<=G;i++)for(let j=0;j<=G-i;j++){const f=(1-d)*i/G,p=(1-d)*j/G;F.push({id:F.length,r:1-f-p,f,p});}
 return F;
}
const balanced={id:-1,r:1,f:0,p:0},direct={id:-2,direct:true};
const pilotProposal={id:-3,r:.4,f:.3,p:.3};
export function densityRatio(c,M,x,ix){
 let log=0;for(let g=0;g<ix.length;g++){
  const p=M.q[x][g][ix[g]],a=M.alt[x][g][ix[g]];
  if(!(p>0)||!(a>0))throw Error("E2.49: выборка вне носителя");
  log+=Math.log(a)-Math.log(p);
 }
 return 2*Math.exp(log);
}
function ratio(c,plan,x,t){return plan.direct?2*(x?c.prior:1-c.prior):plan.r+(x?plan.f:plan.p)*t;}
function sample(c,M,plan,r){
 let x,alt=false;
 if(plan.direct)x=+(r()<c.prior);
 else {const u=r();if(u<plan.r)x=+(r()<.5);else{x=+(u<plan.r+plan.f);alt=true;}}
 return {x,ix:(alt?M.A:M.F)[x].map(F=>draw(F,r()))};
}
function datum(c,M,x,ix){
 const a=select(c,...point(c,M.T,ix)),p=2*(x?c.prior:1-c.prior);
 return {x,ix,a,t:densityRatio(c,M,x,ix),g:[2*+(x===1&&a===0),2*+(x===0&&a===1),p*loss(c,a,x)/M.L,p*+(a===2)]};
}
function histAdd(h,v){const k=[v.x,...v.ix].join(",");h.set(k,(h.get(k)??0)+1);}
function histRows(h){return [...h].map(([k,n])=>[...k.split(",").map(Number),n]);}
function choose(c,grid,means,second){
 // Ratios of second moments to the balanced proposal, using one common
 // pilot. Positive signal only; missing criteria explicitly flagged.
 const base=second[0],active=base.map(v=>v>0),rows=grid.map((plan,i)=>{
  const rel=second[i].map((v,j)=>active[j]?v/base[j]:null),vals=rel.filter(v=>v!==null);
  return {plan,second:second[i],relative:rel,worst:vals.length?Math.max(...vals):null,total:vals.length?sum(vals)/vals.length:null};
 });
 const pick=(key,allowed=rows)=>{const a=allowed.filter(v=>v[key]!==null);return a.length?a.reduce((b,v)=>v[key]<b[key]-1e-12?v:b).plan:grid[0];};
 const single=(j,allowed)=>!active[j]?grid[0]:allowed.reduce((a,b)=>b.relative[j]<a.relative[j]-1e-12?b:a).plan;
 return {means,active,rows,selected:[single(0,rows.filter(v=>v.plan.p===0)),single(1,rows.filter(v=>v.plan.f===0)),pick("worst"),pick("total")]};
}
export function fitMultiRare(c,M,seed){
 const grid=mixtureGrid(c),r=random(seed),means=seq(4).map(()=>0),second=grid.map(()=>seq(4).map(()=>0)),h=new Map();
 for(let i=0;i<c.mrPilot;i++){
  const {x,ix}=sample(c,M,pilotProposal,r),v=datum(c,M,x,ix),q0=ratio(c,pilotProposal,x,v.t);
  if(c.mrAudit)histAdd(h,v);
  v.g.forEach((g,j)=>means[j]+=g/q0/c.mrPilot);
  grid.forEach((p,k)=>{const q=ratio(c,p,x,v.t);v.g.forEach((g,j)=>second[k][j]+=g*g/q/q0/c.mrPilot);});
 }
 return {...choose(c,grid,means,second),proposal:pilotProposal,seed,N:c.mrPilot,hist:c.mrAudit?histRows(h):null};
}
function cap(c,plan){
 if(plan.direct)return [1/c.prior,1/(1-c.prior),1,1];
 const q=plan.r,p=2*Math.max(c.prior,1-c.prior);
 return [2/q,2/q,p/q,p/q];
}
export function exactMultiRare(c,M,plans){
 const shape=M.q[0].map(v=>v.length),S=spaceSize(c),truth=seq(4).map(()=>0),moments=plans.map(()=>seq(4).map(()=>0));
 let mass=0;
 for(let i=0;i<S;i++){
  let h=i;const ix=shape.map(()=>0);for(let g=shape.length-1;g>=0;g--){ix[g]=h%shape[g];h=Math.floor(h/shape[g]);}
  for(let x=0;x<2;x++){
   const pr=.5*ix.reduce((p,j,g)=>p*M.q[x][g][j],1);if(pr===0)continue;
   mass+=pr;const v=datum(c,M,x,ix);v.g.forEach((g,j)=>truth[j]+=pr*g);
   plans.forEach((p,k)=>{const q=ratio(c,p,x,v.t);v.g.forEach((g,j)=>moments[k][j]+=pr*g*g/q);});
  }
 }
 if(Math.abs(mass-1)>1e-8)throw Error("E2.49: ненормированный эталон");
 return {mass,truth,moments,variance:moments.map(a=>a.map((v,j)=>Math.max(0,v-truth[j]**2)))};
}
export function multiRareStudy(raw,rep=0){
 const c=validateMultiRare(raw),calSeed=seedFor(c.seed,910000+rep*100),counts=calibration(c,lawsExt(c).cal,calSeed),M=multiRareModel(c,counts),pilot=fitMultiRare(c,M,seedFor(c.seed,910001+rep*100)),plans=[direct,balanced,...pilot.selected],truth=c.mcExact?exactMultiRare(c,M,plans):null,alpha=c.mcAlpha/(c.reps*MR_METHODS.length*MR_METRICS.length*3),summary=[],trace=[],audits=[];
 for(let k=0;k<plans.length;k++){
  const plan=plans[k],n=c.mcN-(k>=2?c.mrPilot:0),seed=seedFor(c.seed,910010+rep*100+k),r=random(seed),bounds=cap(c,plan),s=seq(4).map(()=>0),ss=seq(4).map(()=>0),hits=[0,0],h=new Map();
  const matrix=[[0,0,0],[0,0,0]];let sw=0,sw2=0,maxW=0;
  for(let i=0;i<n;i++){
   const {x,ix}=sample(c,M,plan,r),v=datum(c,M,x,ix),q=ratio(c,plan,x,v.t),w=2*(x?c.prior:1-c.prior)/q;
   matrix[x][v.a]+=w;sw+=w;sw2+=w*w;maxW=Math.max(maxW,w);
   hits[0]+=+(v.g[0]>0);hits[1]+=+(v.g[1]>0);if(c.mrAudit)histAdd(h,v);
   v.g.forEach((g,j)=>{const z=g/q;if(!Number.isFinite(z)||z<0||z>bounds[j]*(1+1e-9))throw Error("E2.49: нарушена граница вклада");s[j]+=z;ss[j]+=z*z;});
  }
  const out={policy:MR_METHODS[k],kind:k,rep,N:n,matrix:matrix.map(a=>a.map(v=>v/n)),pilotN:k>=2?c.mrPilot:0,totalN:c.mcN,totalGroupDraws:c.mcN*c.groups.length,seed,plan,meanWeight:sw/n,ess:sw*sw/sw2,maxWeight:maxW,fnEvents:hits[0],fpEvents:hits[1]};
  const audit={seed,N:n,plan,bounds,sum:s,sumSquares:ss,hist:c.mrAudit?histRows(h):null};
  MR_METRICS.forEach((metric,j)=>{
   const scale=metric==="loss"?M.L:1,m=s[j]/n,v=Math.max(0,(ss[j]-s[j]*s[j]/n)/(n-1)),I=boundedIntervals(m,v,n,bounds[j],alpha),lo=I.combined[0],hi=I.combined[1],exact=truth?.truth[j],variance=truth?.variance[k][j];
   const row={policy:out.policy,kind:k,metric,estimate:m*scale,SE:Math.sqrt(v/n)*scale,low:lo*scale,high:hi*scale,width:(hi-lo)*scale,bound:bounds[j]*scale,exact:exact===undefined?null:exact*scale,exactVariance:variance===undefined?null:variance*scale**2,exactMSE:variance===undefined?null:variance/n*scale**2,squaredError:exact===undefined?null:((m-exact)*scale)**2,covered:exact===undefined?null:lo<=exact+1e-10&&hi>=exact-1e-10,intervals:Object.fromEntries(Object.entries(I).map(([z,p])=>[z,p.map(v=>v*scale)]))};
   trace.push(row);out[metric]=row.estimate;out[metric+"Low"]=row.low;out[metric+"High"]=row.high;out[metric+"SE"]=row.SE;
   if(exact!==undefined){out["exact"+metric[0].toUpperCase()+metric.slice(1)]=row.exact;out[metric+"MSE"]=row.exactMSE;}
  });
  out.coverage=1-out.abstain;out.coverageLow=1-out.abstainHigh;out.coverageHigh=1-out.abstainLow;
  if(truth)out.exactCoverage=1-truth.truth[3];summary.push(out);audits.push(audit);
 }
 return {appliedModel:c,summary,trace,pilot,counts,calSeed,alphaPerInterval:alpha,model:{q:M.q,alt:M.alt,L:M.L},truth,audits,warning:"E2.49: оценки условных FN/FP, потерь и отказа от автоматизации по фиксированной политике M6; выбор защитной смеси на независимом пилоте, общая стоимость генераций включая пилот. Интервалы Хёффдинга, Бернштейна и KL-Чернова с поправкой на множественность условно по калибровке и пилоту. Стресс-законы заданы, не оцениваются из данных. Межгрупповая зависимость исключена. Нулевой сигнал пилота не доказывает нулевую вероятность. Конечная сетка, не глобальная оптимизация; выигрыш не гарантируется."};
}
