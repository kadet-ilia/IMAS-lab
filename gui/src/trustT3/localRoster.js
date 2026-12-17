// Fixed, prospectively configured observer subsets. No observed quality or delivery
// may be used to select the roster. The global group fault bound is not reduced.
const ok=(v,m)=>{if(!v)throw new RangeError(m)};
const id=x=>typeof x==="string"&&x.length>0&&x.length<=128;
export function localRosterT3(agents,raw,{groups,badBound}={}){
 ok(Array.isArray(agents)&&Array.from(agents).every(id)&&new Set(agents).size===agents.length&&Number.isSafeInteger(groups)&&groups>=1&&groups<agents.length&&Number.isSafeInteger(badBound)&&badBound>=0&&2*badBound<groups,"invalid local roster design");
 ok(raw&&Object.getPrototypeOf(raw)===Object.prototype&&Object.keys(raw).length===agents.length,"invalid roster map");
 const allowed=new Set(agents),entries=agents.map(target=>{
  const list=Object.hasOwn(raw,target)?raw[target]:null;
  ok(Array.isArray(list)&&list.length===groups&&Array.from(list).every(x=>allowed.has(x)&&x!==target)&&new Set(list).size===groups,"invalid target observer roster");
  return [target,Object.freeze([...list])];
 });
 return Object.freeze(Object.fromEntries(entries));
}
// Synthetic planned domains only; no fault labels, quality or current delivery.
export function plannedRosterT3(agents,domains,groups,badBound,mode="local"){
 ok(["local","hybrid"].includes(mode),"invalid planned roster mode");
 ok(Array.isArray(agents)&&Array.isArray(domains)&&domains.length===agents.length&&Array.from(domains).every(x=>typeof x==="string"||Number.isSafeInteger(x)),"invalid planned domains");
 const raw=Object.fromEntries(agents.map((a,i)=>{const near=agents.filter((b,j)=>i!==j&&domains[i]===domains[j]),far=agents.filter((b,j)=>domains[i]!==domains[j]);return [a,(mode==="hybrid"?[...near,...far]:near).slice(0,groups)];}));
 return localRosterT3(agents,raw,{groups,badBound});
}
