// E2.43: nested calibration prefixes, common uniforms across rho endpoints.
import {random} from "./kernel.js";
import {seedFor} from "./extendedModel.js";
import {lawAt} from "./interactionStudy.js";
import {validateExactInteraction,exactInteractionStudy} from "./interactionExact.js";
export const PAIRED_SIZES=[500,2000,5000,20000,100000];
export function pairedStreamSeeds(c,rep=0){return [0,1].map(x=>c.groups.map((_,g)=>seedFor(c.seed,431000+rep*100+x*c.groups.length+g)));}
export function nestedCalibration(raw,sizes=PAIRED_SIZES,rep=0){
 const c=validateExactInteraction(raw);
 if(!Array.isArray(sizes)||!sizes.length||sizes.some((n,i)=>!Number.isInteger(n)||n<1||n>100000||(i&&n<=sizes[i-1])))throw Error("Некорректные объёмы вложенной калибровки");
 const laws=[c.rhoFrom,c.rhoTo].map(r=>lawAt(c,r,"shock")),seeds=pairedStreamSeeds(c,rep);
 const out=sizes.map(()=>laws.map(row=>row.map(a=>a.map(v=>v.map(()=>0)))));
 for(let x=0;x<2;x++)for(let g=0;g<c.groups.length;g++){
  const rng=random(seeds[x][g]);
  const F=laws.map(a=>{let s=0;return a[x][g].map(v=>s+=v);}),count=F.map(a=>a.map(()=>0));
  let p=0;
  for(let i=1;i<=sizes.at(-1);i++){
   const u=rng();
   for(let j=0;j<2;j++){let k=0;while(k<count[j].length-1&&u>=F[j][k])k++;count[j][k]++;}
   if(i===sizes[p]){for(let j=0;j<2;j++)out[p][j][x][g]=count[j].slice();p++;}
  }
 }
 return out;
}
export function pairedInteraction(raw,sizes=PAIRED_SIZES,rep=0){
 const c=validateExactInteraction(raw),counts=nestedCalibration(c,sizes,rep);
 const streamSeeds=pairedStreamSeeds(c,rep);
 return sizes.map((m,i)=>({...exactInteractionStudy({...c,m},rep,counts[i]),streamSeeds}));
}
