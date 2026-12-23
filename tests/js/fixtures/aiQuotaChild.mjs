import {openLocalQuota} from "../../../ai-gateway/security/quotaLocal.mjs";
const [path,subject]=process.argv.slice(2);
if(!path||!["a","b","c"].includes(subject))throw new Error("Invalid quota fixture arguments");
const limits={dailyCalls:10,minuteCalls:20,subjectDailyCalls:10,dailyOutputTokens:100};
const quota=openLocalQuota({path,limits,clock:()=>Date.UTC(2026,0,1)});
let accepted=0;
try{
 for(let i=0;i<10;i++)if(await quota.reserve({subject,maxOutputTokens:1}))accepted++;
}finally{quota.close();}
process.stdout.write(String(accepted)+"\n");
