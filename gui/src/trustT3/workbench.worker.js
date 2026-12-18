import {runT3Workbench} from "./workbench.js";
self.onmessage=({data})=>{try{self.postMessage({ok:true,result:runT3Workbench(data)});}catch(e){self.postMessage({ok:false,error:String(e?.message??e)});}};
