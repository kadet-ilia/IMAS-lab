// E2.23/E2.25: class-conditional independence test on disjoint complete audits.
// Given discordance in both coordinates, concordance is a fair Bernoulli
// under iid conditional independence, regardless of unknown marginal laws.
const BETS=[.1,.25,.5,.75,.9];
function add(a,b){if(a===-Infinity)return b;if(b===-Infinity)return a;const m=Math.max(a,b);return m+Math.log1p(Math.exp(Math.min(a,b)-m));}
export function concordance(a,b,i,j){const sign=Math.sign(a[i]-b[i])*Math.sign(a[j]-b[j]);return sign===0?null:+(sign>0);}
export function fairChange(H,alpha){
 if(!Number.isInteger(H)||H<1||!Number.isFinite(alpha)||alpha<=0||alpha>=1)throw Error("Некорректный горизонт теста зависимости");
 const logs=BETS.flatMap(()=>[-Infinity,-Infinity]),logH=Math.log(H),threshold=-Math.log(alpha);
 let n=0,hit=false;
 return {push(v){if((v!==0&&v!==1)||n>=H)throw Error("Некорректное наблюдение зависимости");
  n++;for(let j=0;j<BETS.length;j++){const b=BETS[j]*(2*v-1);logs[2*j]=add(logs[2*j],-logH)+Math.log1p(b);logs[2*j+1]=add(logs[2*j+1],-logH)+Math.log1p(-b);}
  const idle=n<H?Math.log1p(-n/H):-Infinity,logE=add(idle,logs.reduce(add,-Infinity)-Math.log(logs.length));
  hit||=logE>=threshold;return {n,logE,score:logE/threshold,hit};
 }};
}
export function pairedDependenceMonitor(groups,H,alpha){
 const B=groups.length,F=B*(B-1),pairs=[[],[]],pending=[null,null];
 for(let x=0;x<2;x++)for(let i=0;i<B;i++)for(let j=i+1;j<B;j++)pairs[x].push({i,j,monitor:fairChange(H,alpha/F),n:0,logE:0,first:null});
 let alarm=null,feature=null,score=0;
 return {push(x,full,t){
  if((x!==0&&x!==1)||!Array.isArray(full)||full.length!==B||full.some((v,i)=>!Number.isInteger(v)||v<0||v>groups[i]))throw Error("Некорректный полный аудит");
  if(pending[x]===null){pending[x]=full.slice();return {alarm,feature,score};}
  const a=pending[x];pending[x]=null;
  for(const p of pairs[x]){const v=concordance(a,full,p.i,p.j);if(v===null)continue;const r=p.monitor.push(v);p.n=r.n;p.logE=r.logE;score=Math.max(score,r.score);
   if(r.hit&&p.first===null)p.first=t;
   if(alarm===null&&r.hit){alarm=t;feature="x"+x+":concordance"+p.i+"_"+p.j;}
  }return {alarm,feature,score};
 },summary(){return {alarm,feature,score,tests:pairs.flatMap((ps,x)=>ps.map(p=>({x,i:p.i,j:p.j,n:p.n,logE:p.logE,first:p.first})))}}};
}
