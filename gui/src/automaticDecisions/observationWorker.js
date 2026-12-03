import {inspectCalibration} from "./kernel.js";
self.onmessage=({data})=>{
 try{postMessage({result:inspectCalibration(data.config,data.record,data.request,data.validationCounts)});}
 catch(e){postMessage({error:String(e.message||e)});}
};
