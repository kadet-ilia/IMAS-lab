import {policyStudy,timedPolicyStudy} from "./mcPolicyBenchmark.js";
self.onmessage=({data})=>{try{const result=data.mode==="timed"?timedPolicyStudy(data.config,data.options):policyStudy(data.config,data.options);postMessage({type:"done",mode:data.mode,result});}catch(e){postMessage({type:"error",error:e.message||String(e)});}};
