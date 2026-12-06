// E2.29: joint finite design of roster, reserve roles, feedback and activation.
// Each candidate uses exactly the same calibration and workload streams for
// a given replication. Bounds refer to independent nonempty simulated runs.
import {validateHeterogeneousQueue,heterogeneousQueue} from "./heterogeneousQueue.js";
import {validateQueueAcquisition} from "./queueAcquisition.js";
import {plannedQueueRecords} from "./queueResults.js";
const int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b,real=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b,sum=a=>a.reduce((s,v)=>s+v,0);
const grid=(a,b,n)=>[...new Set(Array.from({length:n},(_,i)=>n===1?a:a+(b-a)*i/(n-1)))];
export function heterogeneousPlan(c){
 validateHeterogeneousQueue(c);
 const pool=c.operatorSpec,N=pool.length,infoModes=c.queueDesignAcquisition?["immediate","fixed","feedback",...(c.queueJointMode?["deadline"]:[])]:["immediate"];
 if(c.queueDesignAcquisition)validateQueueAcquisition(c);
 if(!int(c.queueDesignMaxStaff,1,12)||!["fixed","assign"].includes(c.queueDesignRoles)||!int(c.gainLevels,1,10)||!real(c.gainMin,0,1000)||!real(c.gainMax,c.gainMin,1000)||!int(c.reserveOnMin,c.reserveOff+1,1000)||!int(c.reserveOnMax,c.reserveOnMin,1000)||!int(c.reserveOnLevels,1,10)||!real(c.requiredCoverage,0,1)||!real(c.failureLimit,0,1)||!real(c.riskLimit,0,1000))throw Error("Некорректный план оптимизации неоднородной СМО");
 const gains=grid(c.gainMin,c.gainMax,c.gainLevels),thresholds=[...new Set(grid(c.reserveOnMin,c.reserveOnMax,c.reserveOnLevels).map(Math.round))],candidates=[],units=[];
 function append(staff){
  if(!staff.some(o=>!o.reserve))return;
  for(const gain of gains)for(const on of staff.some(o=>o.reserve)?thresholds:[c.reserveOnMin])for(const infoMode of infoModes){
   const id=candidates.length;
   candidates.push({id,staff:staff.slice(),gain,on,infoMode});
   if(candidates.length*c.queueReps>400)throw Error("Сетка неоднородной СМО: до 400 расчётных единиц; сократите пул, штат, уровни или повторности");
  }
 }
 function visit(i,staff){
  if(i===N){if(staff.length)append(staff);return;}
  visit(i+1,staff);
  if(staff.length>=c.queueDesignMaxStaff)return;
  for(const reserve of c.queueDesignRoles==="assign"?[false,true]:[pool[i].reserve])visit(i+1,[...staff,{...pool[i],reserve}]);
 }
 visit(0,[]);
 if(!candidates.length)throw Error("Нет допустимого штата с постоянным оператором");
 const expected=c.arrival*c.queueHorizon*(1+(c.peakEnd-c.peakStart)*(c.peakMultiplier-1));
 if(candidates.length*c.queueReps*Math.max(1,expected)>2000000)throw Error("Суммарный ожидаемый поток сетки превышает 2 млн запросов");
 if(c.queueDesignAcquisition)validateQueueAcquisition({...c,queueReps:c.queueReps*candidates.filter(v=>v.infoMode!=="immediate").length});
 for(const v of candidates)for(let rep=0;rep<c.queueReps;rep++)units.push({kind:"heterogeneousDesign",candidate:v.id,rep,staff:v.staff,gain:v.gain,on:v.on,infoMode:v.infoMode});
 return units;
}
export function heterogeneousDesign(raw,unit){
 const c={...raw,operatorSpec:unit.staff,feedbackGain:unit.gain,reserveOn:unit.on},r=heterogeneousQueue(c,unit,[3]);
 return {...r,summary:r.summary.map(v=>({...v,candidate:unit.candidate,gain:unit.gain,on:unit.on,infoMode:unit.infoMode??"immediate",roster:unit.staff.map(o=>o.name+(o.reserve?" [Р]":" [П]")).join("; "),operators:unit.staff.length,permanent:unit.staff.filter(o=>!o.reserve).length,reserve:unit.staff.filter(o=>o.reserve).length,capacityCost:sum(unit.staff.map(o=>o.hourly))})),warning:"Конечный перебор назначений, параметров обратной связи и (опционально) информационных политик (четыре в сквозном режиме). Безопасность M6 не зависит от загруженности операторов. Границы средних по сериям не являются гарантией эксплуатации."};
}
export function heterogeneousDesignSummary(c,records){
 const plan=heterogeneousPlan(c),K=plan.length/c.queueReps,map=new Map(),accepted=plannedQueueRecords(records,plan);
 for(const r of accepted.valid){if(r.summary?.length!==1||r.summary[0].rep!==r.unit.rep)continue;const id=r.unit.candidate;if(!map.has(id))map.set(id,[]);map.get(id).push(r);}
 const rows=[];
 for(const a of map.values()){
  const unit=a[0].unit,v=a[0].summary[0],all=a.map(r=>r.summary[0]),valid=all.filter(r=>r.N>0&&["coverage","loss","failed","unsafe"].every(k=>Number.isFinite(r[k]))&&r.coverage>=0&&r.coverage<=1&&r.failed>=0&&r.failed<=1&&r.loss>=0&&r.unsafe>=0),mean=k=>{const values=valid.map(r=>r[k]).filter(Number.isFinite);return values.length?sum(values)/values.length:null;};
  const complete=a.length===c.queueReps&&new Set(a.map(r=>r.unit.rep)).size===c.queueReps&&valid.length===a.length;
  const h=complete?Math.sqrt(Math.log(3*K/c.alpha)/(2*a.length)):null;
  // Staff cost is integrated only over the measured time window. N>=1.
  const L=Math.max(c.b,c.f,c.d),Lmax=Math.max(L,L+Math.max(...unit.staff.map(o=>o.cost))+c.queueWaitCost*c.deadline,c.b+c.failureCost+c.queueWaitCost*c.deadline+(c.queueJointMode&&c.queueDesignAcquisition?Math.max(...unit.staff.map(o=>o.cost)):0))+(c.queueHorizon-c.queueWarmup)*v.capacityCost+(unit.infoMode&&unit.infoMode!=="immediate"?c.queueAcqHorizon*(c.waitCost+Math.max(...c.pomdpAgents.map(a=>a.cost))):0);
  const coverage=mean("coverage"),loss=mean("loss"),failed=mean("failed"),cost=mean("staffCost"),bounded=complete&&accepted.complete&&Number.isFinite(Lmax)&&valid.every(r=>r.loss<=Lmax+1e-9),lower=bounded?Math.max(0,coverage-h):null,upperRisk=bounded?Math.min(Lmax,loss+Lmax*h):null,upperFailure=bounded?Math.min(1,failed+h):null,unsafe=sum(all.map(r=>r.unsafe));
  const status=!complete?"incomplete":unsafe?"not_certified":bounded&&lower>=c.requiredCoverage&&upperRisk<=c.riskLimit&&upperFailure<=c.failureLimit?"simulation_bound":coverage>=c.requiredCoverage&&loss<=c.riskLimit&&failed<=c.failureLimit?"empirical":"not_certified";
  rows.push({candidate:v.candidate,roster:v.roster,operators:v.operators,permanent:v.permanent,reserve:v.reserve,gain:v.gain,gainActive:v.infoMode!=="deadline",on:v.on,infoMode:v.infoMode??"immediate",queries:mean("queries"),informationDelay:mean("informationDelay"),acquisitionCost:mean("acquisitionCost"),informationWaitLoss:mean("informationWaitLoss"),serviceTimeout:mean("serviceTimeout"),queueTimeout:mean("queueTimeout"),meanSojourn:mean("meanSojourn"),sourceUnits:mean("sourceUnits"),capacityCost:v.capacityCost,reps:a.length,validReps:valid.length,coverage,loss,failed,cost,meanStaff:mean("meanStaff"),meanAvailableStaff:mean("meanAvailableStaff"),interruptions:mean("interruptions"),Wq:mean("Wq"),lower,upperRisk,upperFailure,Lmax,status,unsafe,pareto:false});
 }
 const eligible=rows.filter(r=>["simulation_bound","empirical"].includes(r.status));
 for(const r of eligible)r.pareto=!eligible.some(s=>s!==r&&s.cost<=r.cost&&s.loss<=r.loss&&s.failed<=r.failed&&s.coverage>=r.coverage&&(s.cost<r.cost||s.loss<r.loss||s.failed<r.failed||s.coverage>r.coverage));
 return {rows,aux:eligible.filter(r=>r.pareto)};
}
