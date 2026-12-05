// Infinite MMPP/M/s with independent symmetric two-state environment.
// V(n,i)=n^2+a_i n; the phase correction cancels the phase-dependent linear drift.
export function mmppFosterReference(lambda,mu,s,q){
 if(![lambda,mu,q].every(v=>Number.isFinite(v)&&v>0)||!Number.isInteger(s)||s<1)throw Error("Invalid MMPP/M/s drift parameters");
 const rates=[.4*lambda,1.6*lambda],a=[0,1.2*lambda/q],capacity=s*mu,margin=capacity-lambda;
 const constants=rates.map((v,i)=>(v-capacity)*a[i]+v+capacity);
 const threshold=margin>0?Math.max(s,Math.floor(Math.max(...constants)/(2*margin))+1):null;
 const drift=(n,i)=>rates[i]*(2*n+1+a[i])+Math.min(n,s)*mu*(-2*n+1-a[i])+q*(a[1-i]-a[i])*n;
 const maxN=Math.max(40,2*s,Math.min(200,threshold??0));
 return {lambda,mu,s,q,rates,a,capacity,margin,constants,threshold,positiveRecurrent:margin>0,scope:"infinite_MMPP/M/s_independent_symmetric_phase_only",points:Array.from({length:maxN+1},(_,n)=>({n,low:drift(n,0),high:drift(n,1)})),thresholdDrift:threshold===null?null:[drift(threshold,0),drift(threshold,1)]};
}
