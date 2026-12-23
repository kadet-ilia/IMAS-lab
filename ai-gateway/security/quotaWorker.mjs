import {QUOTA_SCHEMA,reserveTransaction,quotaConfig} from "./quota.mjs";
import {GatewayError} from "../core/gateway.mjs";

// A single named Durable Object serializes reservations across Worker instances.
export class AiQuotaObject {
  constructor(state,env){
    this.storage=state.storage;
    this.limits=quotaConfig(env);
    for(const sql of QUOTA_SCHEMA)this.storage.sql.exec(sql);
  }
  async fetch(request){
    if(request.method!=="POST"||new URL(request.url).pathname!=="/reserve")return new Response(null,{status:404});
    try{
      const data=await request.json();
      const sql=this.storage.sql;
      const store={query:(statement,...args)=>sql.exec(statement,...args).toArray(),
        exec:(statement,...args)=>sql.exec(statement,...args)};
      const allowed=this.storage.transactionSync(()=>reserveTransaction(store,data,this.limits,Date.now()));
      return Response.json({allowed});
    }catch{return Response.json({error:"QUOTA_UNAVAILABLE"},{status:503});}
  }
}
export function workerQuota(env){
  const namespace=env.AI_QUOTA;
  if(!namespace||typeof namespace.idFromName!=="function"||typeof namespace.get!=="function")throw new GatewayError("QUOTA_UNAVAILABLE");
  const stub=namespace.get(namespace.idFromName("imas-ai-global-v1"));
  return async ({subject,maxOutputTokens})=>{
    const response=await stub.fetch("https://quota.internal/reserve",{method:"POST",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({subject,maxOutputTokens})});
    if(!response.ok)throw new GatewayError("QUOTA_UNAVAILABLE");
    const result=await response.json();
    if(typeof result.allowed!=="boolean")throw new GatewayError("QUOTA_UNAVAILABLE");
    return result.allowed;
  };
}
