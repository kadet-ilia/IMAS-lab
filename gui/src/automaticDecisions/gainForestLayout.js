// Pure presentation geometry. Filter only undefined means; retain zero.
// All pages use identical bounds and the original order of finite estimates.
export function gainForestLayout(rows,page=0,pageSize=10){
 if(!Array.isArray(rows)||!Number.isInteger(pageSize)||pageSize<1)throw Error("Invalid gain forest input");
 const valid=rows.filter(r=>Number.isFinite(r.mean));
 if(!valid.length)return null;
 let rawLo=0,rawHi=0;
 for(const r of valid)for(const v of [r.mean,r.lo,r.hi])if(Number.isFinite(v)){rawLo=Math.min(rawLo,v);rawHi=Math.max(rawHi,v);}
 const pad=Math.max(1e-8,(rawHi-rawLo)*.06),lo=rawLo-pad,hi=rawHi+pad,pages=Math.ceil(valid.length/pageSize),index=Math.min(Math.max(0,Number.isInteger(page)?page:0),pages-1);
 return {total:valid.length,pages,index,limit:pageSize,visible:valid.slice(index*pageSize,(index+1)*pageSize),lo,hi};
}
