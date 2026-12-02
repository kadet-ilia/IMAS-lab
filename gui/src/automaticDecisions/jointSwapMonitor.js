// E2.44: disjoint same-class audit pairs; coordinate-swap e-factors.
// Null: iid vectors with independent groups (initial epoch only).
// Conditional on swap orbit and past pairs, both orientations have equal mass.
function add(a,b){if(a===-Infinity)return b;if(b===-Infinity)return a;const m=Math.max(a,b);return m+Math.log1p(Math.exp(Math.min(a,b)-m));}
export function swapFactor(a,b,g,weight){
 const u=a.slice(),v=b.slice();u[g]=b[g];v[g]=a[g];
 const p=weight(a)*weight(b),q=weight(u)*weight(v);
 if(!(p>0&&q>0&&Number.isFinite(p+q)))throw Error("Invalid swap predictor");
 // Conservative shrinkage to avoid extremely small multipliers.
 return .1+.9*(2*p/(p+q));
}
export function jointSwapMonitor(shape,H,alpha,window=128){
 if(!shape.length||shape.some(n=>!Number.isInteger(n)||n<2)||!Number.isInteger(H)||H<1||!(alpha>0&&alpha<1)||!Number.isInteger(window)||window<2)throw Error("Invalid joint swap configuration");
 const B=shape.length,S=shape.reduce((a,b)=>a*b,1),idx=a=>a.reduce((s,v,g)=>s*shape[g]+v,0),threshold=Math.log(2*B/alpha),logH=Math.log(H);
 const states=[0,1].map(()=>({pending:null,n:0,counts:new Map(),queue:[],logs:shape.map(()=>-Infinity),first:shape.map(()=>null),e:shape.map(()=>0)}));
 let alarm=null,feature=null,score=0;
 return {push(x,v,t){
  if(![0,1].includes(x)||v.length!==B||v.some((a,g)=>!Number.isInteger(a)||a<0||a>=shape[g]))throw Error("Invalid joint audit vector");
  const s=states[x];
  if(s.pending===null){s.pending=v.slice();return {alarm,feature,score};}
  const a=s.pending,b=v.slice();s.pending=null;s.n++;
  if(s.n>H)throw Error("Joint swap horizon exceeded");
  const w=v=>.5+(s.counts.get(idx(v))??0);
  for(let g=0;g<B;g++){
   const f=swapFactor(a,b,g,w);
   s.logs[g]=add(s.logs[g],-logH)+Math.log(f);
   const idle=s.n<H?Math.log1p(-s.n/H):-Infinity,e=add(idle,s.logs[g]);
   s.e[g]=e;score=Math.max(score,e/threshold);
   if(e>=threshold&&s.first[g]===null){s.first[g]=t;if(alarm===null){alarm=t;feature="x"+x+":joint_swap"+g;}}
  }
  for(const z of [a,b]){const k=idx(z);s.queue.push(k);s.counts.set(k,(s.counts.get(k)??0)+1);}
  while(s.queue.length>window){const k=s.queue.shift(),n=s.counts.get(k)-1;if(n)s.counts.set(k,n);else s.counts.delete(k);}
  return {alarm,feature,score};
 },summary(){return {alarm,feature,score,shape,S,tests:states.flatMap((s,x)=>s.logs.map((_,g)=>({x,g,n:s.n,logE:s.e[g],first:s.first[g]})))}}};
}
