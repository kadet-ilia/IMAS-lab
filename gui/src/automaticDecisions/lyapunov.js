/* E2 Lyapunov P0. Deterministic reference adaptation, not the existing
 * finite-sample adaptive policy or a certificate for the complete IMAS. */
export const STABILITY_VERSION="E2-lyapunov-p0.1";
const EPS=1e-10;
const sum=a=>a.reduce((s,x)=>s+x,0);
const norm2=a=>sum(a.map(x=>x*x));
const isSimplex=a=>a.every(x=>Number.isFinite(x)&&x>=-EPS&&x<=1+EPS)&&Math.abs(sum(a)-1)<=EPS;
const checkBlocks=(a,b)=>Array.isArray(a)&&a.length>0&&a.length<=40&&a.every((v,i)=>Array.isArray(v)&&v.length>=2&&v.length<=51&&(!b||v.length===b[i]?.length)&&isSimplex(v));
export function linearCertificate(gain){
 if(!Number.isFinite(gain)||gain<0||gain>3)throw Error("k must be in [0,3]");
 const eigenvalue=1-gain,rho=Math.abs(eigenvalue),mu=gain*(2-gain);
 return {eigenvalue,rho,margin:1-rho,mu,Q:mu,classification:gain>0&&gain<2?"asymptotic":gain===0||gain===2?"stable_not_asymptotic":"unstable",simplexInvariant:gain>=0&&gain<=1};
}
export function runStability({target,initial,gain=.35,steps=40,tolerance=.01,mode="simplex",pulse=null}){
 if(!["simplex","linear"].includes(mode)||!Number.isInteger(steps)||steps<1||steps>500||!Number.isFinite(tolerance)||tolerance<=0||tolerance>1||!checkBlocks(target)||!checkBlocks(initial,target)||initial.length!==target.length)throw Error("Invalid stability configuration");
 const certificate=linearCertificate(gain);
 if(mode==="simplex"&&!certificate.simplexInvariant)throw Error("Probability adaptation requires 0 ≤ k ≤ 1");
 if(pulse!==null&&(!Number.isInteger(pulse.at)||pulse.at<0||pulse.at>=steps||!checkBlocks(pulse.law,target)||pulse.law.length!==target.length))throw Error("Invalid pulse");
 let state=initial.map(a=>a.slice());
 const rows=[],distance=s=>s.flatMap((a,i)=>a.map((v,j)=>v-target[i][j]));
 for(let t=0;t<=steps;t++){
  const e=distance(state),V=norm2(e),valid=state.every(isSimplex);
  if(!Number.isFinite(V)||mode==="simplex"&&!valid)throw Error("Nonfinite state or probability invariant violated");
  rows.push({t,V,norm:Math.sqrt(V),deltaV:null,expectedDelta:null,simplexValid:valid,forced:false,state:state.map(a=>a.slice())});
  if(t===steps)break;
  const input=pulse?.at===t?pulse.law:target;
  const w=input.flatMap((a,i)=>a.map((v,j)=>v-target[i][j]));
  const next=state.map((a,i)=>a.map((v,j)=>(1-gain)*v+gain*input[i][j]));
  const expectedDelta=-certificate.mu*V+2*gain*(1-gain)*sum(e.map((v,i)=>v*w[i]))+gain*gain*norm2(w);
  rows[t].deltaV=norm2(distance(next))-V;
  rows[t].expectedDelta=expectedDelta;
  rows[t].forced=pulse?.at===t;
  state=next;
 }
 const start=pulse?pulse.at+1:0,base=rows[start].norm;
 // Exact future bound after the final input pulse, not a finite-window heuristic.
 let settling=null;
 if(certificate.rho<1){
  if(base<=tolerance)settling=0;
  else if(certificate.rho===0)settling=1;
  else settling=Math.max(0,Math.ceil(Math.log(tolerance/base)/Math.log(certificate.rho)));
 }else if(certificate.rho===1&&base<=tolerance||base===0)settling=0;
 return {version:STABILITY_VERSION,scope:"deterministic_reference_adaptation",mode,gain,steps,tolerance,target,initial,pulse,dimension:target.reduce((s,a)=>s+a.length-1,0),certificate,rows,summary:{maxNorm:Math.max(...rows.map(r=>r.norm)),finalNorm:rows.at(-1).norm,settlingSteps:settling,settlingOrigin:start,observedWithinHorizon:settling!==null&&start+settling<=steps,simplexValidAll:rows.every(r=>r.simplexValid),maxIdentityResidual:Math.max(...rows.slice(0,-1).map(r=>Math.abs(r.deltaV-r.expectedDelta)/Math.max(1,r.V,Math.abs(r.expectedDelta))))}};
}
