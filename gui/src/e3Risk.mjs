import {enumerate,evaluator,bounds} from './temporalE3.mjs'

export const levels=Array.from({length:21},(_,i)=>i/20)

// Exact grid search. Keep integer comparisons at equality with the alarm threshold.
export function temporalGrid(c,cut,p){
 if(![cut,p].every(x=>Number.isInteger(x)&&x>=0&&x<=100))throw Error('Введите целые проценты от 0 до 100')
 const orders=enumerate(c)
 const curve=levels.map((defense,i)=>{
  const {den,calc}=evaluator(c,p*(20-i),2000)
  const values=Object.fromEntries(orders.map(s=>[s,calc(s)]))
  const {L,H,status}=bounds(orders,values,den,cut)
  return {defense,L,H,status}
 })
 return {curve,minimum:curve.find(r=>r.status==='below')?.defense??null}
}

// One-sided Hoeffding + union bound over all scenario/level combinations.
// Deterministic cases have no sampling uncertainty.
export function assessRisk(rows,c){
 const margin=Math.sqrt(Math.log(rows.length/.05)/(2*c.runs))
 for(const row of rows){
  const certain=row.initialCount/c.agents>=c.criticalFraction
  const blocked=row.defense===1||c.spread===0||c.edgeProbability===0
  row.riskUpper=certain?1:blocked?0:Math.min(1,row.dangerProbability+margin)
  row.belowLimit=row.riskUpper<c.riskLimit
 }
 return [...new Set(rows.map(r=>r.scenario))].map(scenario=>{
  const group=rows.filter(r=>r.scenario===scenario)
  const first=group.find(r=>r.belowLimit)
  return {scenario,minimum:first?.defense??null,risk:first?.dangerProbability??null,upper:first?.riskUpper??null}
 })
}
