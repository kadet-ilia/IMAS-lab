// Selection is prospective: caller supplies exclusively independent pilot runs.
// No test observations, truth-law information or future requests enter the gate.
export const SCHEDULES=Object.freeze([
 {id:"single",admissionPartialLooks:1,admissionPartialSchedule:"linear"},
 {id:"linear",admissionPartialLooks:4,admissionPartialSchedule:"linear"},
 {id:"early",admissionPartialLooks:4,admissionPartialSchedule:"early"},
 {id:"late",admissionPartialLooks:4,admissionPartialSchedule:"late"}
].map(Object.freeze));
export function chooseAdmissionSchedule(rows){
 if(!Array.isArray(rows)||!rows.length||rows.some(r=>r.phase!=="pilot"))throw Error("Only independent pilot rows may select a schedule");
 const ids=new Set(rows.map(r=>r.key)),pairs=new Set();
 for(const r of rows){
  if(!SCHEDULES.some(z=>z.id===r.schedule)||typeof r.key!=="string"||![r.loss,r.fn,r.fp,r.safeFN,r.safeFP,r.coverage].every(Number.isFinite)||r.fn<0||r.fn>1||r.fp<0||r.fp>1||r.safeFN<0||r.safeFN>1||r.safeFP<0||r.safeFP>1||r.coverage<0||r.coverage>1)throw Error("Invalid pilot row");
  const k=r.key+":"+r.schedule;if(pairs.has(k))throw Error("Duplicate pilot row");pairs.add(k);
 }
 if(rows.length!==ids.size*SCHEDULES.length)throw Error("Unbalanced pilot design");
 const results=SCHEDULES.map(s=>{
  const rr=rows.filter(r=>r.schedule===s.id),n=rr.length;
  const avg=f=>rr.reduce((a,r)=>a+f(r),0)/n;
  // Lexicographic selection, never a new certificate: first empirical excess
  // of class-conditional error caps, then mean loss, then coverage and simplicity.
  return {...s,n,excess:avg(r=>Math.max(0,r.fn-r.safeFN)+Math.max(0,r.fp-r.safeFP)),loss:avg(r=>r.loss),coverage:avg(r=>r.coverage)};
 });
 results.sort((a,b)=>a.excess-b.excess||a.loss-b.loss||b.coverage-a.coverage||a.admissionPartialLooks-b.admissionPartialLooks||a.id.localeCompare(b.id));
 return {selected:results[0],candidates:results,scope:"Independent pilot ranking only; no statistical certificate of superiority"};
}
