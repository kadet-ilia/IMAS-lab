// Distinct single-digit/letter event IDs. Exact integer weights on a common scale.
export const alphabet='0123456789ab'
export function random(seed){
 let x=seed>>>0
 return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}
}
export function shuffle(xs,r){
 const a=[...xs]
 for(let i=a.length-1;i;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a
}
export function pairs(ids){return [...ids].flatMap((a,i)=>[...ids.slice(i+1)].map(b=>a+b))}
export const fits=(s,P)=>P.every(([a,b])=>s.indexOf(a)<s.indexOf(b))
export function validate({edges,start,K,P=[],n=6}){
 const valid=x=>Number.isInteger(x)&&x>=0&&x<n
 if(!Number.isInteger(n)||n<2||n>30||!edges.length||edges.length>12||!Number.isInteger(K)||K<1||K>n||
 !start.length||!start.every(valid)||new Set(start).size!==start.length||
 edges.some(e=>e.length!==2||!e.every(valid)||e[0]===e[1]))throw Error('Некорректный протокол')
 const ids=alphabet.slice(0,edges.length)
 if(P.some(x=>typeof x!=='string'||x.length!==2||x[0]===x[1]||![...x].every(e=>ids.includes(e))))throw Error('Ошибка порядка')
 let rest=ids
 while(rest){
  const next=rest.split('').filter(b=>P.some(x=>x[1]===b&&rest.includes(x[0]))).join('')
  if(next===rest)throw Error('Цикл предшествования')
  rest=next
 }
 return ids
}
export function enumerate(c,limit=6000){
 const ids=validate(c),P=c.P||[],out=[]
 function walk(s,left){
  if(out.length>=limit)throw Error('Лимит порядков, результат неопределён')
  if(!left){out.push(s);return}
  for(const a of left)if(!P.some(x=>x[1]===a&&left.includes(x[0])))walk(s+a,left.replace(a,''))
 }
 walk('',ids);return out
}
const pop=x=>{let k=0;while(x){x&=x-1;k++}return k}
export function evaluator(c,p=1,d=2){
 validate(c)
 if(![p,d].every(Number.isSafeInteger)||p<0||p>d||d<=0)throw Error('Ошибка вероятности')
 const e=Object.fromEntries(c.edges.map(([a,b],i)=>[alphabet[i],[1<<a,1<<b]]))
 const init=c.start.reduce((x,a)=>x|(1<<a),0),a=BigInt(p),b=BigInt(d-p),D=BigInt(d)
 const den=D**BigInt(c.edges.length)
 // Skip ineffective trials. Only a successful state change branches recursively.
 function mass(s,i,x,w){
  if(pop(x)>=c.K)return w
  for(;i<s.length;i++){
   const [u,v]=e[s[i]]
   if((x&u)&&!(x&v)){
    const unit=w/D
    return mass(s,i+1,x|v,unit*a)+mass(s,i+1,x,unit*b)
   }
  }
  return 0n
 }
 return {den,calc:s=>mass(s,0,init,den)}
}
export function bounds(orders,values,den,cut=10){
 if(!orders.length)throw Error('Нет порядков')
 let low=orders[0],high=low,sum=0,yes=0
 for(const s of orders){
  if(values[s]<values[low])low=s
  if(values[s]>values[high])high=s
  sum+=Number(values[s])/Number(den)
  if(100n*values[s]>=BigInt(cut)*den)yes++
 }
 const L=Number(values[low])/Number(den),H=Number(values[high])/Number(den)
 return {L,H,W:H-L,low,high,yes,total:orders.length,mean:sum/orders.length,
 status:yes===0?'below':yes===orders.length?'above':'unknown'}
}
export function relations(c,orders){
 const U=pairs(alphabet.slice(0,c.edges.length)).filter(k=>orders.some(s=>fits(s,[k]))&&orders.some(s=>!fits(s,[k])))
 const C=U.filter(([i,j])=>{
  const [a,b]=c.edges[alphabet.indexOf(i)],[u,v]=c.edges[alphabet.indexOf(j)]
  return (b===u)!==(a===v)
 })
 return {U,C}
}
export function select(orders,values,den,cut=10,allowed=null){
 const y=new Map(orders.map(s=>[s,100n*values[s]>=BigInt(cut)*den])),w={}
 for(const [s,label] of y)for(let i=0;i<s.length-1;i++){
  const k=s.slice(i,i+2)
  if(k[0]>k[1]||w[k]||(allowed&&!allowed.includes(k)))continue
  const t=s.slice(0,i)+k[1]+k[0]+s.slice(i+2)
  if(y.has(t)&&label!==y.get(t))w[k]=[s,t]
 }
 return w
}
export function solve(c,cut=10,p=50){
 if(!Number.isInteger(cut)||cut<0||cut>100)throw Error('Ошибка порога')
 const orders=enumerate(c),{den,calc}=evaluator(c,p,100)
 const v=Object.fromEntries(orders.map(s=>[s,calc(s)]))
 const {U,C}=relations(c,orders)
 return {...bounds(orders,v,den,cut),U,C,witnesses:select(orders,v,den,cut,C)}
}
