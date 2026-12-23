import {DatabaseSync} from "node:sqlite";
import {isAbsolute} from "node:path";
import {QUOTA_SCHEMA,reserveTransaction,validateQuotas} from "./quota.mjs";
import {GatewayError} from "../core/gateway.mjs";

export function openLocalQuota({path,limits,clock=Date.now}){
  if(typeof path!=="string"||!isAbsolute(path))throw new GatewayError("QUOTA_PATH_REQUIRED");
  const q=validateQuotas(limits),db=new DatabaseSync(path);
  try{
    db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
    for(const sql of QUOTA_SCHEMA)db.exec(sql);
  }catch(e){db.close();throw e;}
  const store={query:(sql,...args)=>db.prepare(sql).all(...args),exec:(sql,...args)=>db.prepare(sql).run(...args)};
  return {
    async reserve(request){
      db.exec("BEGIN IMMEDIATE");
      try{
        // The local gateway supplies the resolved connection for discovery and generation.
        const minuteOnly=request?.connectionId==="ollama-local";
        const allowed=reserveTransaction(store,request,q,clock(),{minuteOnly});
        db.exec("COMMIT");
        return allowed;
      }
      catch(e){db.exec("ROLLBACK");throw e;}
    },
    close(){db.close();}
  };
}
