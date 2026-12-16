// Time-uniform lower bound on the running average of conditional means
// of bounded group observations. No independence across identities required.
// Finite risk spending across data-dependent restart episodes.
export const T3_SEQUENTIAL_VERSION="t3-sequential-0.5.0";
const ok=(x,m)=>{if(!x)throw new RangeError(m)};
const pos=x=>Number.isSafeInteger(x)&&x>0;
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
export function sequentialConfig(raw={}){
 const c={horizon:100,agents:21,contexts:1,risk:.025,maxEpisodes:2,minSamples:5,
  lambdas:[.25,.5,1,1.5,2,3,4],maxDrift:0,fastFloor:.5,admitLower:.6,retainLower:.5,...raw};
 ok([c.horizon,c.agents,c.contexts,c.maxEpisodes,c.minSamples].every(pos)&&c.minSamples<=c.horizon&&c.maxEpisodes<=c.horizon,"invalid sequential horizon or episodes");
 ok(c.risk>0&&c.risk<1&&[c.maxDrift,c.fastFloor,c.admitLower,c.retainLower].every(unit)&&c.retainLower<=c.admitLower,"invalid sequential policy");
 ok(Array.isArray(c.lambdas)&&c.lambdas.length>0&&c.lambdas.length<=64&&c.lambdas.every(x=>Number.isFinite(x)&&x>0&&x<=20)&&new Set(c.lambdas).size===c.lambdas.length,"invalid mixture");
 const delta=c.risk/(c.agents*c.contexts*c.maxEpisodes);
 ok(delta>0,"risk allocation underflow");
 return Object.freeze({...c,lambdas:Object.freeze([...c.lambdas]),delta});
}
const key=c=>JSON.stringify([c.horizon,c.agents,c.contexts,c.risk,c.maxEpisodes,c.minSamples,c.lambdas,c.maxDrift,c.fastFloor,c.admitLower,c.retainLower]);
// Jensen lower bound on the log mixture of exponential supermartingales.
// For each lambda: log M >= lambda*S - n*log(1+p*(exp(lambda)-1)),
// when p is the running mean of predictable conditional means.
function logEvidence(n,sum,p,lambdas){
 const logs=lambdas.map(l=>l*sum-n*Math.log1p(p*Math.expm1(l)));
 const max=Math.max(...logs);
 return max+Math.log(logs.reduce((s,x)=>s+Math.exp(x-max),0)/logs.length);
}
export function sequentialLower(n,sum,raw={}){
 const c=sequentialConfig(raw);
 ok(Number.isSafeInteger(n)&&n>=0&&n<=c.horizon&&Number.isFinite(sum)&&sum>=0&&sum<=n,"invalid sufficient statistics");
 if(!n)return 0;
 const threshold=-Math.log(c.delta);
 if(logEvidence(n,sum,0,c.lambdas)<threshold)return 0;
 let lo=0,hi=1;
 for(let i=0;i<48;i++){const m=(lo+hi)/2;if(logEvidence(n,sum,m,c.lambdas)>=threshold)lo=m;else hi=m;}
 // Correct for drift between average predictable means and current mean.
 return Math.max(0,lo-c.maxDrift*(n-1)/2);
}
export function createSequential(raw={}){
 const c=sequentialConfig(raw);
 return {tick:0,episode:1,n:0,sum:0,certificate:null,lower:0,pendingRestart:false,exhausted:false,configKey:key(c)};
}
export function stepSequential(state,q,raw={}){
 const c=sequentialConfig(raw);
 ok(state.configKey===key(c)&&state.tick<c.horizon,"sequential configuration mismatch or horizon exhausted");
 ok(q===null||unit(q),"invalid group quality");
 const tick=state.tick+1;
 let {episode,n,sum,certificate,pendingRestart,exhausted}=state;
 if(pendingRestart){
  if(episode>=c.maxEpisodes)exhausted=true;
  else{episode++;n=0;sum=0;}
  pendingRestart=false;certificate=null;
 }
 if(exhausted)return {...state,tick,certificate:null,lower:0,pendingRestart:false,exhausted:true,checkpoint:false};
 n++;sum+=q??0;
 const lower=sequentialLower(n,sum,c);
 const gate=q!==null&&q>=c.fastFloor;
 const prior=certificate!==null;
 if(prior&&(!gate||lower<c.retainLower)){
  certificate=null;pendingRestart=true;
 }else if(gate&&n>=c.minSamples&&lower>=(prior?c.retainLower:c.admitLower)){
  certificate={tick,episode,n,lower};
 }else certificate=null;
 return {tick,episode,n,sum,certificate,lower,pendingRestart,exhausted,checkpoint:true,configKey:state.configKey};
}
