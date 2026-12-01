// A parity copula changes the joint law while preserving all one- and
// two-dimensional marginals. Three uniform first bits obey even parity.
import {draw} from "./extendedModel.js";
import {jointIndex} from "./jointCalibration.js";
export function parityUniforms(r,N,order=3){
 if(!Number.isInteger(N)||!Number.isInteger(order)||order<3||order>N)throw Error("Некорректный порядок паритетной зависимости");
 const bits=Array.from({length:order-1},()=>+(r()>=.5));bits.push(bits.reduce((a,b)=>a^b,0));
 return Array.from({length:N},(_,i)=>i<order?(bits[i]+r())/2:r());
}
export function higherOrderSampler(c,q,r,eta,order=3){
 const F=q.map(row=>row.map(a=>{let s=0;return a.map(v=>s+=v);}));
 return ()=>{const x=+(r()<c.prior),u=r()<eta?parityUniforms(r,c.groups.length,order):c.groups.map(()=>r()),full=[],ix=c.groups.map((n,g)=>{
  const j=draw(F[x][g],u[g]);full.push(j);let m=0,k=0;for(let i=0;i<n;i++)if(r()<1-c.drop){m++;k+=+(i<j);}return m*(m+1)/2+k;
 });return {x,ix,full};};
}
export function fullCellFeatures(groups,full,limit=128){
 const shape=groups.map(n=>n+1),K=shape.reduce((a,b)=>a*b,1);
 if(K>limit)throw Error("Контроль совместных категорий: не более "+limit+" полных состояний");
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


// Predetermined contrast family, all subsets of size >=3. Does not
// adapt the feature family to the test stream or omit undetected cells.
export function subsetParityFeatures(groups,full){
 if(full.length!==groups.length||groups.length>8)throw Error("Контрасты всех порядков: до 8 групп");
 const bits=full.map((v,g)=>+(2*v>groups[g])),out=[];
 for(let mask=1;mask<2**groups.length;mask++){
  const ix=groups.map((_,g)=>g).filter(g=>mask&(1<<g));if(ix.length<3)continue;
  out.push(["parity"+ix.join("_"),+(ix.reduce((v,g)=>v^bits[g],0)===0)]);
 }
 return out;
}
