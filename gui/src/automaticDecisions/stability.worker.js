import {BASE,validateExt,lawsExt} from "./extendedModel.js";
import {runStability} from "./lyapunov.js";
import {trajectoryAnalytics,decisionAnalytics,ANALYTICS_VERSION} from "./stabilityAnalytics.js";
import {runP2} from "./stabilityP2.js";
const parse=s=>s.split(",").map(x=>x.trim()===""?NaN:Number(x));
const mix=(q,h)=>q.map(a=>a.map((v,j)=>(1-h)*v+h*Number(j===0)));
self.onmessage=({data:raw})=>{try{
 const d=raw.study==="extended"?{...raw,mode:"simplex",gain:raw.p2.gain,steps:raw.p2.steps,tolerance:.01,pulseAt:-1,pulseMix:0}:raw;
 if(![d.initialMix,d.pulseMix].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!Number.isInteger(d.pulseAt)||d.pulseAt< -1)throw Error("Некорректная интенсивность или момент импульса");
 const c=validateExt({...BASE,groups:parse(d.groups),u:[parse(d.u0),parse(d.u1)],rho:parse(d.rho),prior:d.prior,drop:d.drop,b:d.b,f:d.f,d:d.d,c:d.c,stress:"none",eta:0});
 const target=lawsExt(c).nominal.flat();
 const r=runStability({target,initial:mix(target,d.initialMix),gain:d.gain,steps:d.steps,tolerance:d.tolerance,mode:d.mode,pulse:d.pulseAt===-1?null:{at:d.pulseAt,law:mix(target,d.pulseMix)}});
 const base={...r,config:{...d},analyticsVersion:ANALYTICS_VERSION,analytics:trajectoryAnalytics(r)};
 if(d.study==="extended"){
  postMessage({type:"progress",message:"Расчёт расширенной серии",completed:1,total:2,percent:50});
  const p2=runP2(base,c,d.p2);
  postMessage({type:"done",result:{...base,p2}});
 }else{
  postMessage({type:"progress",message:"Оценивание автоматических решений",completed:1,total:2,percent:50});
  postMessage({type:"done",result:{...base,decisions:decisionAnalytics(r,c,{radius:d.radius,boxRadius:d.boxRadius,checkpoints:d.checkpoints})}});
 }
}catch(e){postMessage({type:"error",error:e.message||String(e)});}};
