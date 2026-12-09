import {GatewayError} from "../core/gateway.mjs";
import {verifyPacketHash} from "../analysis/packet.mjs";
const fail=code=>{throw new GatewayError(code);};
const keys=["evidenceId","metric","unit","kind","value","lower","upper","alpha"];
const same=(a,b)=>a===b;
export async function validateScientificReport(packet,context,output){
 await verifyPacketHash(packet);
 if(context?.context?.packetSha256!==packet.packetSha256||!Array.isArray(context.evidenceIds))fail("CONTEXT_PACKET_MISMATCH");
 let report;try{report=JSON.parse(output);}catch{fail("REPORT_JSON_INVALID");}
 if(!report||Object.keys(report).sort().join(",")!=="claims,packetSha256"||report.packetSha256!==packet.packetSha256||
  !Array.isArray(report.claims)||!report.claims.length||report.claims.length>24)fail("REPORT_SCHEMA_INVALID");
 const allowed=new Set(context.evidenceIds),lookup=new Map(packet.facts.map(f=>[f.id,f])),seen=new Set(),verified=[];
 for(const claim of report.claims){
  if(!claim||typeof claim!=="object"||Array.isArray(claim)||Object.keys(claim).sort().join(",")!==[...keys].sort().join(","))fail("REPORT_SCHEMA_INVALID");
  const f=lookup.get(claim.evidenceId);
  if(!f||!allowed.has(f.id)||seen.has(f.id))fail("EVIDENCE_REFERENCE_INVALID");
  if(keys.slice(1).some(k=>!same(claim[k],f[k])))fail("EVIDENCE_VALUE_MISMATCH");
  if(packet.experiment==="E4"&&(f.kind==="adjusted_p"||f.unit==="p_value"||f.unit==="probability"))fail("STATISTICAL_SCOPE_INVALID");
  seen.add(f.id);verified.push({...f});
 }
 // Verified content is rendered only from the evidence registry, never from free model prose.
 return {schemaVersion:"imas-scientific-report-v1",packetSha256:packet.packetSha256,sourceSha256:packet.sourceSha256,
  status:"evidence_checked",scientificAcceptance:false,sourceAudit:packet.sourceAudit,selection:context.context.selection,
  selectedCount:verified.length,availableCount:allowed.size,coverage:verified.length/allowed.size,
  limitations:[...packet.limitations,"Evidence consistency is not scientific validity, completeness of interpretation or expert approval."],
  claims:verified};
}
