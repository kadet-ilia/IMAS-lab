// R4: view-only contracts; never alter experiment identities, metrics or raw values.
export const PRESENTATION_KEY="imas-e2-presentation-v1";
export const METHOD_COLORS=Object.freeze({3:"#2164ba",4:"#0a947b",6:"#db6b38",7:"#7955a8",8:"#5d8eaa",9:"#9b7946",10:"#6e7786",11:"#ad647b",12:"#446b85",13:"#a24e66",14:"#356c54",15:"#8a5d26"});
export const SERIES_COLORS=Object.freeze(["#2164ba","#db6b38","#0a947b","#7955a8","#9b7946","#5d8eaa","#ad647b","#6e7786"]);
export const PRIMARY_KPI_LIMIT=6;
export const FIGURES_PER_PAGE=3;
export const ROLES=Object.freeze(["context","primary","support","table","conclusion","export","diagnostic"]);
export function methodColor(id,fallback="#6e7786"){
 const match=String(id??"").match(/^(?:[mM])?(\d+)$/);
 return match?METHOD_COLORS[Number(match[1])]??fallback:fallback;
}
export function seriesColor(key,index=0){
 const m=String(key??"").match(/^[mM](\d+)(?:$|[ :|/])/);
 return m?methodColor(m[1],SERIES_COLORS[index%SERIES_COLORS.length]):SERIES_COLORS[index%SERIES_COLORS.length];
}
export function panelRole(role,className=""){
 if(role!=null){if(!ROLES.includes(role))throw Error("Unknown research presentation role");return role;}
 return className.split(/\s+/).includes("r27-summary-panel")?"table":"diagnostic";
}
export const panelInitiallyOpen=role=>role!=="diagnostic";
export function figurePages(count,limit=FIGURES_PER_PAGE){
 if(!Number.isInteger(count)||count<0||!Number.isInteger(limit)||limit<1||limit>4)throw Error("Invalid figure page");
 return Array.from({length:Math.ceil(count/limit)},(_,i)=>({from:i*limit,to:Math.min(count,(i+1)*limit)}));
}

 // Joint state/action masses, not conditional error rates. No fabricated zero for absent evidence.
export function decisionMatrix(row,tolerance=1e-8){
 if(!Number.isFinite(tolerance)||tolerance<0)throw Error("Invalid matrix tolerance");
 if(!row)return null;
 const {threat_prior:p,true_negative:tn,false:fp,miss:fn,true_positive:tp,coverage}=row;
 if(![p,tn,fp,fn,tp,coverage].every(Number.isFinite))return null;
 const masses=[[tn,fp,1-p-tn-fp],[fn,tp,p-fn-tp]];
 if(p<0||p>1||coverage<0||coverage>1||masses.flat().some(v=>v < -tolerance||v>1+tolerance)||Math.abs(tn+fp+fn+tp-coverage)>tolerance)return null;
 // A tiny negative residual is a rounding artefact, not a negative probability.
 return masses.map(r=>r.map(v=>v<0?0:v>1?1:v));
}
