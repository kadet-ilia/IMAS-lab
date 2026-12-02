// Report integrity is not authenticity. A self-hashed JSON cannot certify a model.
import matrix from "./verificationMatrix.json" with {type:"json"};
export const VERIFICATION_MATRIX=matrix;
export const REQUIRED_CHECKS=["adaptive-replay","heterogeneous-replay","article-parity","extended-reference","next-reference","late-reference","audited-reference","unit-tests","browser"];
const hex=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
export async function inspectVerification(raw){
 const envelope=typeof raw==="string"?JSON.parse(raw):raw;
 if(!envelope||typeof envelope.payload!=="string"||!hex(envelope.sha256))throw Error("Неверный формат отчёта");
 const bytes=new TextEncoder().encode(envelope.payload);
 if(bytes.length>5*1024*1024)throw Error("Размер отчёта превышает 5 МБ");
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
 if(digest!==envelope.sha256)throw Error("Нарушена целостность отчёта SHA-256");
 const p=JSON.parse(envelope.payload);
 if(p.schema!=="imas-e2-verification-v1"||!(/^[a-f0-9]{40}$/).test(p.commit??"")||p.scientificAcceptance!==false||p.operationalAcceptance!==false||!Array.isArray(p.checks)||p.checks.length!==REQUIRED_CHECKS.length)throw Error("Некорректная структура протокола");
 const ids=new Set();
 for(const c of p.checks){
  if(!REQUIRED_CHECKS.includes(c.id)||ids.has(c.id)||!["passed","failed","not_run"].includes(c.status)||typeof c.command!=="string")throw Error("Некорректный перечень проверок");
  if(c.status==="not_run"?c.exitCode!==null||c.logSha256!==null:(!Number.isInteger(c.exitCode)||!hex(c.logSha256)||((c.exitCode===0)!==(c.status==="passed"))))throw Error("Несогласованное состояние проверки");
  ids.add(c.id);
 }
 if(p.checks.some(c=>c.status==="passed"&&c.id.endsWith("-replay")&&(!Number.isInteger(c.metrics?.configurations)||c.metrics.configurations<128)))throw Error("Недостаточный объём replay");
 return {...p,integrityVerified:true,sourceAuthenticated:false,reportedPassed:p.checks.filter(c=>c.status==="passed").length,reportedComplete:p.checks.every(c=>c.status==="passed"),sha256:digest};
}
