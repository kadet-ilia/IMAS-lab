// Fixed-sample paired differences D in [-L,L]. One-sided empirical
// Bernstein (Maurer--Pontil, Theorem 4, rescaled to [0,1]).
// Union over predeclared looks; no claim under arbitrary nonstationarity.
export function pairedRisk(differences,L,alpha,looks=1,charge=0,horizon=1){
 const n=differences.length;
 if(n<2||!Number.isFinite(L)||L<=0||differences.some(v=>!Number.isFinite(v)||Math.abs(v)>L+1e-10)||!Number.isFinite(alpha)||alpha<=0||alpha>=1||!Number.isSafeInteger(looks)||looks<1||!Number.isFinite(charge)||charge<0||!Number.isSafeInteger(horizon)||horizon<1)throw Error("Некорректный парный контроль риска");
 const mean=differences.reduce((s,v)=>s+v,0)/n,variance=differences.reduce((s,v)=>s+(v-mean)**2,0)/(n-1),log=Math.log(2*looks/alpha);
 const radius=Math.sqrt(2*variance*log/n)+14*L*log/(3*(n-1));
 const lower=Math.max(-L,mean-radius),required=charge/horizon;
 return {N:n,mean,variance,radius,lower,required,accepted:lower>required,method:"empirical_bernstein"};
}
