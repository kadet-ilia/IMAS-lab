import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
const mod=name=>import(pathToFileURL('gui/src/trustT3/'+name+'.js').href);
const {contextConfigT3,createContextEDetectorT3,stepContextEDetectorT3}=await mod("context");
const {sequentialConfig,sequentialLower}=await mod("sequential");
const model=sequentialConfig({horizon:160}),rows=[];
for(let j=0;j<12;j++){
 const m=[9,13,20][j%3],beta=.9*(m-4)/m,ctx=contextConfigT3({horizon:160,agents:21,systemRisk:.025},{nominal:beta});
 let state=createContextEDetectorT3(ctx),sum=0;
 for(let n=1;n<=160;n++){
 const x=((17*n+7*j)%23)/22;
 sum+=1-.3*x;
 state=stepContextEDetectorT3(state,x,"nominal",ctx);
 rows.push([j,n,state.logE,sequentialLower(n,sum,model)]);
 }
}
writeFileSync(new URL("states.json",import.meta.url),JSON.stringify(rows));
