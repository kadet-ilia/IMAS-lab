// Isolated process: one result at a time, never retain an entire series.
import {batchEvaluate} from "../src/automaticDecisions/batchStudy.js";
import {performance} from "node:perf_hooks";
process.on("message",m=>{
 try{
  const start=performance.now(),cpu=process.cpuUsage(),record=batchEvaluate(m.config,m.unit),elapsed=performance.now()-start,usage=process.cpuUsage(cpu);
  const payload=JSON.stringify(record),bytes=Buffer.byteLength(payload);
  if(bytes>m.maxRecordBytes)throw Error("Record exceeds configured size limit");
  process.send({id:m.id,payload,profile:{pid:process.pid,wallMs:elapsed,cpuMs:(usage.user+usage.system)/1000,rssBytes:process.memoryUsage().rss,heapBytes:process.memoryUsage().heapUsed,peakRssBytes:process.resourceUsage().maxRSS*1024,bytes}});
 }catch(e){process.send({id:m.id,error:String(e.message||e)});}
});
