// Frozen factorial campaign, independent configuration seeds, paired algorithms.
import {BASE,seedFor} from "../../gui/src/automaticDecisions/extendedModel.js";
import {OPT_P2_DEFAULTS,P2_METHODS,compareJoint} from "../../gui/src/automaticDecisions/optimizationP2.js";
export const CAMPAIGN_SCHEMA="e2-opt-p2-campaign-1",ROOT=20261264,CONFIGS=64,FULL_REPS=5,PILOT_REPS=3;
export const PILOT=Array.from({length:16},(_,i)=>{const level=Math.floor(i/4),j=i%4,strict=j&1,correlated=j>>1,queue=(level+j)&1,stress=(strict^correlated^(level&1));return level*16+strict*8+correlated*4+queue*2+stress;});
export function campaignConfig(index,reps=FULL_REPS){
 if(!Number.isInteger(index)||index<0||index>=CONFIGS)throw Error("Invalid configuration");
 const level=index>>4,N=[4,6,8,12][level],strict=!!(index&8),correlated=!!(index&4),queue=!!(index&2),strongStress=!!(index&1),B=N/2,groups=Array(B).fill(2),u0=groups.map((_,g)=>.12+.025*(g%3)),intensity=strongStress?.15:.001;
 return {...BASE,...OPT_P2_DEFAULTS,experiment:"jointP2",seed:seedFor(ROOT,index*1024),groups,u:[u0,u0.map(v=>1-v)],rho:groups.map(()=>correlated?.65:.1),prior:.35,drop:.25,alpha:.05,structMax:2,structSearch:N<=6?"exact":"local",structPopulation:12,structGenerations:3,structMutation:.5,structBlock:200,structTest:300,structReps:reps,optP2MinAgents:N<=4?2:N-1,optP2Budget:12,optP2Compare:true,optP2Radii:3,optMethods:P2_METHODS,requiredCoverage:strict?.85:.1,riskLimit:strict?1:3,optFNMax:strict?.05:.65,optFPMax:strict?.05:.65,optTV:.05,optCostMax:100,agentCost:1,groupCost:2,optP2Queue:queue,optP2StaffMin:1,optP2StaffMax:3,optP2StaffCost:1,optP2Arrival:8,optP2Service:5,optP2Deadline:.25,optP2WaitMax:.15,optP2Drift:intensity,optP2Cross:intensity,optP2MNAR:intensity,optP2Bias:intensity,scenario:{index,N,strict,correlated,queue,strongStress}};
}
export function campaignUnit(index,rep,reps=FULL_REPS){
 const config=campaignConfig(index,reps),unit={kind:"jointP2",rep},runs=compareJoint(config,unit);
 return {schema:CAMPAIGN_SCHEMA,index,rep,config,runs};
}
export function compactUnit(unit){
 const {index,rep,config,runs}=unit;
 return {index,rep,scenario:config.scenario,algorithms:runs.map(r=>({algorithm:r.algorithm,status:r.status,id:r.selected?.id??null,method:r.selected?.method??null,agents:r.selected?.agents??null,staff:r.selected?.staff??null,objective:r.selected?.upperRisk??null,tight:r.selected?.tight??null,fnUpper:r.selected?.fnUpper??null,fpUpper:r.selected?.fpUpper??null,robustRadius:r.selected?.robustRadius??null,cost:r.selected?.cost??null,queueWait:r.selected?.queueWait??null,gap:r.referenceGap,epsilon:r.epsilon,recall:r.exactFrontRecall,rules:r.rules.length,candidates:r.rows.length,front:r.front.length,nominal:r.test?.loss??null,stress:r.stress?.loss??null,stressWithinRadius:r.stressWithinRadius??null,testStatus:r.testBounds?.status??null,gain:r.gain?.mean??null,gainLow:r.gain?.lo??null,gainHigh:r.gain?.hi??null,price:r.profile.find(v=>v.epsilon===config.optTV)?.price??null,marginal:r.utility?.map(v=>({agents:v.agents,gain:v.marginalGain}))??[],seeds:r.seeds}))};
}
