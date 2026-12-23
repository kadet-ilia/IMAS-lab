// Offline decision evaluation. Qualification ticks are always reported separately.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
export function evaluateDecisions(trajectory,method,{warmup=0,tolerance=.1}={}){
 ok(Array.isArray(trajectory)&&trajectory.length>0&&Number.isSafeInteger(warmup)&&warmup>=0&&warmup<trajectory.length&&Number.isFinite(tolerance)&&tolerance>=0,"invalid evaluation window");
 ok(trajectory.every((r,i)=>r.step===i+1&&Number.isFinite(r.truth)&&(r[method]===null||typeof r[method]==="number"&&!(!Number.isFinite(r[method])&&!Number.isNaN(r[method])))),"invalid trajectory");
 const evalPart=rows=>{
  let accepted=0,correct=0,ss=0,attacks=0,attackAccepted=0,attackCorrect=0;
  for(const r of rows){
   const attack=r.attack_active===1||r.attack_active===true;
   if(attack)attacks++;
   if(!Number.isFinite(r[method]))continue;
   accepted++;if(attack)attackAccepted++;
   const e=r[method]-r.truth;ss+=e*e;
   if(Math.abs(e)<=tolerance){correct++;if(attack)attackCorrect++;}
  }
  const n=rows.length;
  return {ticks:n,accepted,correctCount:correct,incorrectCount:accepted-correct,abstainCount:n-accepted,
    coverage:n?accepted/n:null,correct:n?correct/n:null,incorrect:n?(accepted-correct)/n:null,abstain:n?(n-accepted)/n:null,
    rmse:accepted?Math.sqrt(ss/accepted):null,attackTicks:attacks,attackCoverage:attacks?attackAccepted/attacks:null,attackCorrect:attacks?attackCorrect/attacks:null};
 };
 return {full:evalPart(trajectory),qualification:evalPart(trajectory.slice(0,warmup)),operational:evalPart(trajectory.slice(warmup))};
}
export function expectedLoss(m,beta){
 ok(m&&[m.incorrect,m.abstain].every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&m.incorrect+m.abstain<=1+1e-12&&Number.isFinite(beta)&&beta>=0,"invalid loss");
 return m.incorrect+beta*m.abstain;
}
// Pareto set minimizing incorrect decisions and abstentions. No hidden scalarization.
export function paretoDecisions(rows){
 ok(Array.isArray(rows),"invalid alternatives");
 for(const r of rows)expectedLoss(r,0);
 return rows.filter(x=>!rows.some(y=>y!==x&&y.incorrect<=x.incorrect&&y.abstain<=x.abstain&&(y.incorrect<x.incorrect||y.abstain<x.abstain)));
}
