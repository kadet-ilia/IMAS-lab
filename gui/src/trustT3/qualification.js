// Scheduled one-sided confidence bounds for the robust group statistic.
// The estimand is the conditional mean of the zero-imputed group observation,
// NOT the probability that a node is uncompromised. No independence across
// groups is assumed. The conditional mean/drift assumptions require calibration.
export const T3_QUALIFICATION_VERSION="t3-qualification-0.3.0";
const ok=(x,m)=>{if(!x)throw new RangeError(m)};
const posInt=x=>Number.isSafeInteger(x)&&x>0;
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
export function qualificationConfig(raw={}){
  const c={horizon:100,agents:21,contexts:1,risk:.025,window:40,stride:40,maxDrift:0,fastFloor:.5,...raw};
  ok([c.horizon,c.agents,c.contexts,c.window,c.stride].every(posInt)&&c.window<=c.horizon,"invalid qualification schedule");
  ok(c.risk>0&&c.risk<1&&unit(c.maxDrift)&&unit(c.fastFloor),"invalid qualification risk or drift");
  const checkpoints=1+Math.floor((c.horizon-c.window)/c.stride);
  const delta=c.risk/(c.agents*c.contexts*checkpoints);
  ok(delta>0,"risk allocation underflow");
  return Object.freeze({...c,checkpoints,delta});
}
const configKey=c=>JSON.stringify([c.horizon,c.agents,c.contexts,c.risk,c.window,c.stride,c.maxDrift,c.fastFloor]);
export function createQualification(raw={}){
  const c=qualificationConfig(raw);
  return {tick:0,samples:[],certificate:null,configKey:configKey(c)};
}
export function stepQualification(state,q,raw={}){
  const c=qualificationConfig(raw);
  ok(state.configKey===configKey(c)&&state.tick<c.horizon,"qualification configuration mismatch or horizon exhausted");
  ok(q===null||unit(q),"invalid group quality");
  const tick=state.tick+1, samples=[...state.samples,q??0].slice(-c.window);
  let certificate=state.certificate;
  const checkpoint=tick>=c.window&&(tick-c.window)%c.stride===0;
  if(checkpoint){
    const mean=samples.reduce((a,b)=>a+b,0)/c.window;
    const radius=Math.sqrt(Math.log(1/c.delta)/(2*c.window));
    const lower=Math.max(0,mean-radius-c.maxDrift*(c.window-1)/2);
    certificate={tick,mean,radius,lower};
  }
  // An old certificate cannot re-enable a node immediately after a bad tick.
  if(q===null||q<c.fastFloor)certificate=null;
  const age=certificate?tick-certificate.tick:null;
  if(age!==null&&age>=c.stride)certificate=null;
  const lower=certificate?Math.max(0,certificate.lower-c.maxDrift*(tick-certificate.tick)):0;
  return {tick,samples,certificate,lower,checkpoint,configKey:state.configKey};
}
// Analytic design diagnostics; no stochastic result or guarantee of availability.
export function qualificationFeasibility(raw={},quality=.92,threshold=.6){
  const c=qualificationConfig(raw);ok(unit(quality)&&unit(threshold),"invalid quality or threshold");
  const radius=Math.sqrt(Math.log(1/c.delta)/(2*c.window));
  const lower=Math.max(0,quality-radius-c.maxDrift*(c.window-1)/2);
  return {window:c.window,stride:c.stride,checkpoints:c.checkpoints,delta:c.delta,radius,lower,feasible:lower>=threshold};
}
// Preallocated risk across a finite number of epochs. Does not authorize a reset.
export function epochRiskPlan({totalRisk=.05,epochs=1}={}){
  ok(totalRisk>0&&totalRisk<1&&posInt(epochs),"invalid epoch budget");
  return Object.freeze(Array.from({length:epochs},(_,i)=>Object.freeze({epoch:i+1,risk:totalRisk/epochs})));
}
