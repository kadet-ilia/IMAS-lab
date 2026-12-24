// A4 new, fixed exploratory pilot. Not the historical confirm-1 campaign.
import fs from "node:fs";
import {trackingStudy,trackingGrid,switchingVector} from "../../gui/src/automaticDecisions/dynamicsTrackingP2.js";
import {adaptiveStudy,adaptiveGrid} from "../../gui/src/automaticDecisions/dynamicsAdaptiveP2.js";
import {resourceDynamicsStudy,resourceDynamicsGrid} from "../../gui/src/automaticDecisions/dynamicsResourceP2.js";
const output=process.argv[2];if(!output||fs.existsSync(output))throw Error("Provide a new output file");
const tracking={target:[[.2,.3,.5],[.6,.4]],initial:[[.5,.3,.2],[.4,.6]],reps:12};
const c={experiment:"scenarioP2",dynScenario:"step",dynCompound:true,steps:2400,delay:5,updateEvery:20,changeAt:.25,shift:1,prior:.4,drop:.05,alpha:.05,alarmAlpha:.05,family:"l1",groups:[4,4],u:[[.02,.03],[.98,.97]],rho:[.02,.02],rhoScale:1,b:4,f:2,d:.1,c:1.5,dynGateN:150,dynGateAttempts:2,dynRiskMax:1.5,dynCoverageMin:.1,dynFNMax:.2,dynFPMax:.2,dynViolationMax:.01,dynBlockSize:50,dynRecoveryWindow:100,dynWindow:150,dynP2Reps:2,seed:381726,dynPeriod:300,dynSwitchProbability:.03};
const data={schema:"e2-a4-expansion-pilot-1",tracking:trackingStudy(tracking),trackingGrid:trackingGrid(tracking),switching:switchingVector([[.5,1],[0,.5]],[[.5,0],[1,.5]]),adaptive:["step","gradual","variance","recurrent"].map(dynScenario=>adaptiveStudy({...c,dynScenario,dynCompound:dynScenario!=="variance"})),recoveryGrid:adaptiveGrid({...c,steps:400,dynWindow:30,dynP2Reps:1,dynGateN:30,dynBlockSize:20,dynRecoveryWindow:40}),resource:resourceDynamicsStudy(),resourceGrid:resourceDynamicsGrid(),scientificAcceptance:false,operationalApproval:false};
fs.writeFileSync(output,JSON.stringify(data),{flag:"wx"});
console.log(JSON.stringify({trackingCells:data.trackingGrid.rows.length,adaptiveUnits:data.adaptive.reduce((s,v)=>s+v.units.length,0),requests:data.adaptive.reduce((s,v)=>s+v.units.length*v.config.steps,0),recoveryCells:data.recoveryGrid.rows.length/6,resourceCells:data.resourceGrid.rows.length/3,scientificAcceptance:false}));
