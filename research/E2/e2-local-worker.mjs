// Isolated process: one result at a time, never retain an entire series.
import {batchEvaluate} from "../../gui/src/automaticDecisions/batchStudy.js";
import {performance} from "node:perf_hooks";
import {numpyClient,numpyInput,numpyRecord} from "./e2-numpy-bridge.mjs";
let python=null;
const close=()=>python?.close();
process.on("disconnect",()=>{close();process.exit(0);});
process.on("SIGTERM",()=>{close();process.exit(0);});
process.on("message",async m=>{
 try{
  const start=performance.now(),cpu=process.cpuUsage();let record,extra={engineUsed:"node"};
  if(m.engine==="numpy"){
   python??=numpyClient(m.python);
   const v=numpyInput(m.config,m.unit),a=await python.calculate(v.input),z=numpyRecord(m.config,m.unit,v,a.result,start);record=z.record;extra={...a.profile,engineUsed:z.engineUsed,observations:z.observations,ambiguous:z.ambiguous};
  }else record=batchEvaluate(m.config,m.unit);
  const elapsed=performance.now()-start,usage=process.cpuUsage(cpu);
  const payload=JSON.stringify(record),bytes=Buffer.byteLength(payload);
  if(bytes>m.maxRecordBytes)throw Error("Record exceeds configured size limit");
  process.send({id:m.id,payload,profile:{pid:process.pid,wallMs:elapsed,cpuMs:(usage.user+usage.system)/1000,rssBytes:process.memoryUsage().rss,heapBytes:process.memoryUsage().heapUsed,peakRssBytes:process.resourceUsage().maxRSS*1024,bytes,...extra}});
 }catch(e){process.send({id:m.id,error:String(e.message||e)});}
});
