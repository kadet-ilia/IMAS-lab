import {spawn} from "node:child_process";
import readline from "node:readline";
import {fileURLToPath} from "node:url";
import {validateExt,lawsExt,calibration,tables,transform,marginal,spaceSize} from "../../gui/src/automaticDecisions/extendedModel.js";
import {extrem} from "../../gui/src/automaticDecisions/kernel.js";
import {batchEvaluate} from "../../gui/src/automaticDecisions/batchStudy.js";
const sum=a=>a.reduce((s,v)=>s+v,0),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export const numpyPath=fileURLToPath(new URL("./e2-numpy-kernel.py",import.meta.url));
export function numpyInput(raw,unit){
 const c=validateExt({...raw,...unit.values,seed:unit.seed,reps:1,stress:"none",eta:0});
 if(c.batchTarget!=="exact"||spaceSize(c)>300000)throw Error("NumPy supports batchTarget=exact only, at most 300000 observations");
 const counts=calibration(c,lawsExt(c).cal),T=tables(c,counts),H=transform(c,T.G);
 return {c,counts,T,H,input:{config:c,shape:T.G.map(g=>g.pairs.length),low:T.low,high:T.high,law:marginal(H,lawsExt(c).nominal),nom:marginal(H,T.hat),chunk:16384}};
}
export function numpyRecord(raw,unit,v,result,start){
 if(result.ambiguous>0)return {record:batchEvaluate(raw,unit),engineUsed:"node-boundary-fallback",observations:result.observations,ambiguous:result.ambiguous};
 const {c,T,H,counts}=v,z=result.metrics;
 let tight=Math.max(0,z.nomCoverage-T.D);
 if(c.family==="l1"){
  let penalty=0;
  for(let x=0;x<2;x++){
   const e=T.radii[x],rem=Math.max(0,(e.reduce((a,b)=>a*(1+b),1)-1-sum(e))/2);
   let d=0;
   for(let g=0;g<c.groups.length;g++){
    const h=Array.from({length:c.groups[g]+1},(_,j)=>dot(result.first[x][g],H[g].map(row=>row[j])));
    d+=dot(h,T.hat[x][g])+extrem(h.map(v=>-v),T.hat[x][g],e[g]);
   }
   penalty+=(x?c.prior:1-c.prior)*(Math.max(0,d)+rem);
  }
  tight=Math.max(tight,z.nomCoverage-penalty,0);
 }
 const summary={policy:"M6",coverage:z.coverage,loss:z.loss,miss:z.miss,false:z.false,tight,upperRisk:Math.min(Math.max(c.b,c.f,c.d,c.c),z.nomLoss+Math.max(c.b,c.f,c.d,c.c)*T.D),posteriorMass:z.posteriorMass,violation:z.violation,assumptionsValid:true};
 return {record:{unit,summary:[summary],primary:{counts,stress:"none",eta:0},ms:performance.now()-start},engineUsed:"numpy",observations:result.observations,ambiguous:0};
}
export function numpyClient(python){
 const child=spawn(python,["-u",numpyPath],{stdio:["pipe","pipe","inherit"],env:{...process.env,OPENBLAS_NUM_THREADS:"1",OMP_NUM_THREADS:"1",MKL_NUM_THREADS:"1"}});
 const lines=readline.createInterface({input:child.stdout});let current=null,dead=null;
 const fail=e=>{dead=e;if(current){current.reject(e);current=null;}};
 child.on("error",fail);child.on("exit",(c,s)=>fail(Error("Python worker exited: "+c+"/"+s)));child.stdin.on("error",fail);
 lines.on("line",line=>{if(!current)return;const q=current;current=null;try{const v=JSON.parse(line);if(v.error)throw Error(v.error);q.resolve(v);}catch(e){q.reject(e);}});
 return {close(){child.stdin.end();child.kill();},async calculate(input){if(dead)throw dead;if(current)throw Error("Concurrent Python calls not supported");return new Promise((resolve,reject)=>{current={resolve,reject};child.stdin.write(JSON.stringify(input)+"\n",e=>{if(e)fail(e);});});}};
}
