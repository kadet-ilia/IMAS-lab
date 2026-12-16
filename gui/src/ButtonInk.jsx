// Cursor-driven pigment mixing for all HTML button surfaces, including portals.
import {useEffect} from "react";
import "./theme/buttonInk.css";

const BUTTONS='button,input[type="button"],input[type="submit"],input[type="reset"],[role="button"],[role="radio"]';
const ACTIVE="data-imas-ink-active";
const clamp=(v,min=0,max=100)=>Math.min(max,Math.max(min,v));
const lerp=(a,b,k)=>a+(b-a)*k;
const props=["x","y","tail-x","tail-y","eddy-x","eddy-y","angle","strength","base-image","base-size","base-position","base-repeat"];
function eligible(node){
  return node instanceof HTMLElement && node.isConnected &&
    !node.matches(":disabled,[aria-disabled='true']") &&
    !node.closest("[inert],[aria-disabled='true']");
}
function findButton(node){
  return node instanceof Element?node.closest(BUTTONS):null;
}
function coordinates(button,event){
  const r=button.getBoundingClientRect();
  return {x:clamp((event.clientX-r.left)/Math.max(r.width,1)*100),y:clamp((event.clientY-r.top)/Math.max(r.height,1)*100)};
}

/** One active surface and at most one animation frame. No React renders per pointer movement. */
export function installButtonInk(doc=document){
  const win=doc.defaultView;
  if(!win)return ()=>{};
  const reduced=win.matchMedia("(prefers-reduced-motion: reduce)");
  let active=null,frame=0,lastTime=0;
  function set(button,key,value){button.style.setProperty("--imas-ink-"+key,value);}
  function clear(){
    if(frame)win.cancelAnimationFrame(frame);
    frame=0;lastTime=0;
    if(!active)return;
    const button=active.button;
    button.removeAttribute(ACTIVE);
    for(const key of props)button.style.removeProperty("--imas-ink-"+key);
    active=null;
  }
  function schedule(){if(!frame)frame=win.requestAnimationFrame(paint)}
  function paint(time){
    frame=0;
    const s=active;
    if(!s||reduced.matches||!eligible(s.button)){clear();return}
    const dt=lastTime?Math.min(50,time-lastTime):16.7;
    lastTime=time;
    const k=1-Math.exp(-dt/45),trail=1-Math.exp(-dt/145);
    s.x=lerp(s.x,s.tx,k);s.y=lerp(s.y,s.ty,k);
    s.tailX=lerp(s.tailX,s.x,trail);s.tailY=lerp(s.tailY,s.y,trail);
    s.angle=lerp(s.angle,s.targetAngle,k);
    s.strength=lerp(s.strength,s.leaving?0:1,1-Math.exp(-dt/(s.leaving?78:45)));
    const radians=s.angle*Math.PI/180;
    set(s.button,"x",s.x.toFixed(2)+"%");set(s.button,"y",s.y.toFixed(2)+"%");
    set(s.button,"tail-x",s.tailX.toFixed(2)+"%");set(s.button,"tail-y",s.tailY.toFixed(2)+"%");
    set(s.button,"eddy-x",clamp(100-s.tailX+Math.cos(radians)*18,-25,125).toFixed(2)+"%");
    set(s.button,"eddy-y",clamp(100-s.tailY+Math.sin(radians)*18,-25,125).toFixed(2)+"%");
    set(s.button,"angle",s.angle.toFixed(1)+"deg");set(s.button,"strength",s.strength.toFixed(3));
    if(s.leaving&&s.strength<.015){clear();return}
    if(Math.abs(s.x-s.tx)+Math.abs(s.y-s.ty)+Math.abs(s.tailX-s.x)+Math.abs(s.tailY-s.y)>.15||
      Math.abs(s.angle-s.targetAngle)>.15||Math.abs(s.strength-(s.leaving?0:1))>.005)schedule();
    else lastTime=0;
  }
  function start(button,p){
    clear();
    const base=win.getComputedStyle(button);
    // Keep an existing gradient/image (e.g. Run) below the pigment layers.
    set(button,"base-image",base.backgroundImage||"none");
    set(button,"base-size",base.backgroundSize||"auto");
    set(button,"base-position",base.backgroundPosition||"0% 0%");
    set(button,"base-repeat",base.backgroundRepeat||"repeat");
    set(button,"strength","0");
    active={button,x:p.x,y:p.y,tx:p.x,ty:p.y,tailX:p.x,tailY:p.y,
      angle:110,targetAngle:110,strength:0,leaving:false};
    button.setAttribute(ACTIVE,"");
    schedule();
  }
  function move(event){
    if(reduced.matches||event.pointerType==="touch"){clear();return}
    const button=findButton(event.target);
    if(!eligible(button)){if(active&&!active.leaving){active.leaving=true;schedule()}return}
    const p=coordinates(button,event);
    if(active?.button!==button){start(button,p);return}
    const s=active;
    const dx=p.x-s.tx,dy=p.y-s.ty;
    // The swept distance rotates the mixing field; reversing direction reverses the swirl.
    s.targetAngle+=clamp(dx*.95+dy*.70,-75,75);
    if(Math.abs(s.targetAngle)>3600){const turns=Math.trunc(s.targetAngle/360)*360;s.angle-=turns;s.targetAngle-=turns;}
    s.tx=p.x;s.ty=p.y;s.leaving=false;schedule();
  }
  function out(event){
    if(!active)return;
    if(active.button.contains(event.relatedTarget instanceof Node?event.relatedTarget:null))return;
    if(active.button.contains(event.target instanceof Node?event.target:null)){active.leaving=true;schedule()}
  }
  function cancel(){clear()}
  const observer=new MutationObserver(clear);
  observer.observe(doc.documentElement,{attributes:true,attributeFilter:["data-theme","data-sketch"]});
  // Delegation also covers conditional controls, dialogs and dynamically mounted buttons.
  doc.addEventListener("pointerover",move,{passive:true,capture:true});
  doc.addEventListener("pointermove",move,{passive:true,capture:true});
  doc.addEventListener("pointerout",out,{passive:true,capture:true});
  doc.addEventListener("pointercancel",cancel,{passive:true,capture:true});
  win.addEventListener("blur",cancel);
  reduced.addEventListener("change",cancel);
  return ()=>{
    clear();observer.disconnect();
    doc.removeEventListener("pointerover",move,true);doc.removeEventListener("pointermove",move,true);
    doc.removeEventListener("pointerout",out,true);doc.removeEventListener("pointercancel",cancel,true);
    win.removeEventListener("blur",cancel);reduced.removeEventListener("change",cancel);
  };
}
export function ButtonInk(){
  useEffect(()=>installButtonInk(),[]);
  return null;
}
