import {alphabet,random,shuffle,pairs,fits,enumerate,evaluator,bounds} from '../../gui/src/temporalE3.mjs'
export const families=['chain','hub','groups','random']
export const frames=[['01','12','23','34'],['01','21','13','14'],['01','02','23','34'],[]]
export const qs=[0,.2,.5,.8,1]
export function generate(seed,N,seen=new Set()){
 const r=random(seed), pool=[]
 for(let a=0;a<6;a++)for(let b=0;b<6;b++)if(a!==b)pool.push(''+a+b)
 const out=[]
 for(const [f,family] of families.entries()){
  let count=0
  while(count<N){
   const list=[...new Set([...frames[f],...shuffle(pool,r)])].slice(0,7)
   const ref=shuffle('0123456',r).join('')
   const labels=new Map([['0',0]])
   const key=[...ref].map(i=>[...list[i]].map(x=>{
    if(!labels.has(x))labels.set(x,labels.size)
    return labels.get(x)
   }).join('')).join(',')
   if(seen.has(key))continue
   seen.add(key)
   const reveal=shuffle(pairs('0123456'),r).map(k=>fits(ref,[k])?k:k[1]+k[0])
   out.push({family,id:family+'-'+count++,edges:list.map(x=>[...x].map(Number)),ref,reveal,start:[0],K:3,n:6})
  }
 }
 return out
}
export const P=(c,q)=>c.reveal.slice(0,Math.floor(q*21))
export function base(c){
 const orders=enumerate(c),{den,calc}=evaluator(c)
 const v=Object.fromEntries(orders.map(s=>[s,calc(s)]))
 const curves=qs.map(q=>bounds(orders.filter(s=>fits(s,P(c,q))),v,den))
 return {orders,v,den,curves}
}
