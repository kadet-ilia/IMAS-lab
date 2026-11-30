// A parity copula changes the joint law while preserving all one- and
// two-dimensional marginals. Three uniform first bits obey even parity.
import {draw} from "./extendedModel.js";
import {jointIndex} from "./jointCalibration.js";
export function parityUniforms(r,N){
 if(!Number.isInteger(N)||N<3)throw Error("Требуются минимум три группы");
 const a=+(r()>=.5),b=+(r()>=.5),bits=[a,b,a^b];
 return Array.from({length:N},(_,i)=>i<3?(bits[i]+r())/2:r());
}
export function higherOrderSampler(c,q,r,eta){
 const F=q.map(row=>row.map(a=>{let s=0;return a.map(v=>s+=v);}));
 return ()=>{const x=+(r()<c.prior),u=r()<eta?parityUniforms(r,c.groups.length):c.groups.map(()=>r()),full=[],ix=c.groups.map((n,g)=>{
  const j=draw(F[x][g],u[g]);full.push(j);let m=0,k=0;for(let i=0;i<n;i++)if(r()<1-c.drop){m++;k+=+(i<j);}return m*(m+1)/2+k;
 });return {x,ix,full};};
}
export function fullCellFeatures(groups,full){
 const shape=groups.map(n=>n+1),K=shape.reduce((a,b)=>a*b,1);
 if(K>128)throw Error("Контроль совместных категорий: не более 128 полных состояний");
 const j=jointIndex(shape,full);
 return Array.from({length:K},(_,i)=>["cell"+i,+(i===j)]);
}


// Predetermined, bounded parity contrasts on thresholded full counts.
// The thresholds depend only on group sizes, not on the audited outcomes.
export function tripleParityFeatures(groups,full){
 if(full.length!==groups.length)throw Error("Некорректный полный аудит");
 const bits=full.map((v,g)=>+(2*v>groups[g])),out=[];
 for(let i=0;i<bits.length;i++)for(let j=i+1;j<bits.length;j++)for(let k=j+1;k<bits.length;k++)
  out.push(["parity"+i+"_"+j+"_"+k,+( (bits[i]^bits[j]^bits[k])===0)]);
 return out;
}
