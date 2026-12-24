import fs from "node:fs";
import {random} from "../../gui/src/automaticDecisions/kernel.js";
import {EXTRA_DEFAULTS} from "../../gui/src/automaticDecisions/extendedStudies.js";
import {monitorStudy} from "../../gui/src/automaticDecisions/adequacyMonitor.js";
const rng=random(20261203),rows=[];
for(let i=0;i<16;i++){
 const B=3+i%2,groups=Array(B).fill(1),mode=["driftAll","cross","mnar","higherOrder"][i%4];
 const c={...EXTRA_DEFAULTS,seed:10000+i,groups,u:[groups.map(()=>.1+.25*rng()),groups.map(()=>.65+.25*rng())],rho:groups.map(()=>0),prior:.2+.6*rng(),m:800,steps:1200,delay:3+i%7,changeAt:.3+.3*rng(),monitorRef:1500,monitorReps:1,monitorStress:mode,monitorDependence:"omnibus",monitorOrder:B,monitorAuditMode:"selective",monitorAuditBase:.2+.65*rng(),monitorAuditPriority:rng(),monitorAuditCost:.01+.04*rng(),monitorMin:20,window:100,shortWindow:20,updateEvery:20,experiment:"monitor",monitorRecovery:i%2?"observedKL":"off",monitorRecoveryGuard:"on",recoveryTrain:100,recoveryValidation:100};
 const r=monitorStudy(c,{kind:"monitor",rep:0,shift:i<8?0:.5+.5*rng()});
 rows.push({c,unit:r.unit,audit:r.audit,events:r.events,summary:r.summary,recovery:r.recovery,locations:r.locations});
}
fs.writeFileSync(process.argv[2]||"selective-reference.json",JSON.stringify(rows));
console.log("E2.23_REFERENCE "+JSON.stringify({cases:rows.length,requests:rows.reduce((s,r)=>s+r.c.steps,0),audits:rows.reduce((s,r)=>s+r.audit.requested,0)}));
