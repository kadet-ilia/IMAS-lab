import {useEffect} from "react";
import {e2Help} from "./e2HelpCatalog.js";
import "./e2ContextHelp.css";

// Progressive annotation of shared E2 HTML: never insert children into
// React-managed labels/tables or change visible text / calculation records.
export function useE2ContextHelp(mainRef,studyId){
 useEffect(()=>{
  if(studyId!=="uncertainty")return;
  const main=mainRef.current,sidebar=main?.previousElementSibling;
  if(!main)return;
  const roots=[main,...(sidebar?.matches("aside.sidebar")?[sidebar]:[])];
  const popup=document.createElement("div");popup.className="e2-context-popup";popup.setAttribute("role","tooltip");popup.hidden=true;document.body.append(popup);
  const touched=new Set(),controlDescriptions=new Set(),focusable=new Set();
  let active=null,timer=null,hovered=null;
  const panelContext=node=>node.closest(".panel")?.querySelector(".panel-header h2")?.textContent?.trim()||node.closest(".sidebar-section")?.querySelector("h3")?.textContent?.trim()||"";
  const clean=node=>{const clone=node.cloneNode(true);clone.querySelectorAll("input,select,textarea,svg,.parameter-tooltip,[role=tooltip]").forEach(n=>n.remove());return clone.textContent.trim().replace(/\s+/g," ");};
  function annotate(node,label,kind,note="",control=null){
   const info=e2Help(label,{kind,context:panelContext(node),note});if(!info)return;
   node.dataset.e2Help=info.text;node.dataset.e2HelpQuality=info.quality;
   if(node.querySelector(".parameter-tooltip"))node.dataset.e2HelpExisting="true";else delete node.dataset.e2HelpExisting;
   touched.add(node);
   const described=control||node;
   if(!described.hasAttribute("aria-description")){described.setAttribute("aria-description",info.text);controlDescriptions.add(described);}
   else if(controlDescriptions.has(described)&&described.getAttribute("aria-description")!==info.text)described.setAttribute("aria-description",info.text);
   if(!control&&node.matches("th,dt,.kpi-label,.panel-header h2,.recharts-legend-item-text,.e2a-legend > span,.e2a-bound > span:first-child")&&!node.hasAttribute("tabindex")&&!node.querySelector("a,button,input,select")){node.tabIndex=0;focusable.add(node);}
  }
  function scan(){
   timer=null;
   for(const root of roots){
    for(const label of root.querySelectorAll("label")){
     const control=label.control||label.querySelector("input,select,textarea");if(!control||control.type==="hidden")continue;
     const target=label.querySelector(".field-term")||label.querySelector(".field-label")||
      label.querySelector(":scope > span:not(:has(input,select,textarea))")||
      label.querySelector(":scope > span:has(> input[type=checkbox], > input[type=radio])")||label;
     const note=label.querySelector(".parameter-tooltip [role=tooltip]")?.textContent??"";
     const name=control.getAttribute("aria-label")||clean(target)||clean(label);
     annotate(target,name,"parameter",note,control);
    }
    for(const control of root.querySelectorAll("input[aria-label],select[aria-label],textarea[aria-label]")){
     if(control.closest("label")||control.type==="hidden")continue;
     const name=control.getAttribute("aria-label");
     // Standalone range controls receive an adjacent icon on their container.
     const parent=control.parentElement;if(parent&&parent.querySelectorAll("input,select,textarea").length===1)annotate(parent,name,"parameter","",control);
     else if(!control.hasAttribute("aria-description")){control.setAttribute("aria-description",e2Help(name,{kind:"parameter"}).text);controlDescriptions.add(control);}
    }
    for(const node of root.querySelectorAll(".kpi-label,dt,th,.panel-header h2,.recharts-legend-item-text,.e2a-legend > span,.e2a-bound > span:first-child")){
     const name=clean(node);if(!name||/^[-−+]?\d+(?:[.,]\d+)?%?$/.test(name))continue;
     const note=node.closest(".kpi")?.querySelector(".kpi-note")?.textContent||node.closest(".panel-header")?.querySelector("p")?.textContent||"";
     annotate(node,name,"indicator",note);
    }
    // Metric names in table bodies (e.g. MC reports) are indicators too;
    // don't decorate arbitrary numerical cells or change table exports.
    for(const node of root.querySelectorAll("tbody td:first-child,tbody td:nth-child(2)")){
     const raw=node.textContent.trim();if(!raw||raw.length>90||/^[-−+]?\d/.test(raw))continue;
     const name=clean(node);if(!name||name.length>90)continue;const info=e2Help(name);
     if(info?.quality==="definition")annotate(node,name,"indicator");
    }
   }
   for(const node of touched)if(!node.isConnected)touched.delete(node);
   for(const node of controlDescriptions)if(!node.isConnected)controlDescriptions.delete(node);
   for(const node of focusable)if(!node.isConnected)focusable.delete(node);
   if(active&&!active.isConnected)hide();
  }
  const schedule=()=>{if(timer===null)timer=setTimeout(scan,80);};
  function hide(){active=null;popup.hidden=true;}
  function show(node){if(!node?.dataset.e2Help||!node.isConnected)return;active=node;popup.textContent=node.dataset.e2Help;popup.hidden=false;const r=node.getBoundingClientRect(),w=popup.offsetWidth,h=popup.offsetHeight;popup.style.left=Math.max(8,Math.min(window.innerWidth-w-8,r.right-w))+"px";popup.style.top=(r.bottom+h+12<=window.innerHeight?r.bottom+6:Math.max(8,r.top-h-6))+"px";}
  const anchor=node=>node?.closest?.("[data-e2-help]")||node?.closest?.("label")?.querySelector("[data-e2-help]");
  const over=e=>{const node=anchor(e.target);if(node){hovered=node;show(node);}};
  const out=e=>{const node=anchor(e.target),next=anchor(e.relatedTarget);if(node&&node!==next){hovered=null;if(active===node)hide();}};
  const focus=e=>{const node=anchor(e.target);if(node)show(node);};
  const blur=e=>{if(!hovered)hide();};
  const escape=e=>{if(e.key==="Escape")hide();};
  const reposition=()=>{if(active)show(active);};
  const observer=new MutationObserver(schedule);
  for(const root of roots){observer.observe(root,{childList:true,subtree:true,characterData:true});root.addEventListener("pointerover",over);root.addEventListener("pointerout",out);root.addEventListener("focusin",focus);root.addEventListener("focusout",blur);}
  document.addEventListener("keydown",escape);window.addEventListener("resize",reposition);window.addEventListener("scroll",reposition,true);scan();
  return ()=>{observer.disconnect();if(timer!==null)clearTimeout(timer);for(const root of roots){root.removeEventListener("pointerover",over);root.removeEventListener("pointerout",out);root.removeEventListener("focusin",focus);root.removeEventListener("focusout",blur);}document.removeEventListener("keydown",escape);window.removeEventListener("resize",reposition);window.removeEventListener("scroll",reposition,true);popup.remove();for(const n of touched){delete n.dataset.e2Help;delete n.dataset.e2HelpQuality;delete n.dataset.e2HelpExisting;}for(const n of controlDescriptions)n.removeAttribute("aria-description");for(const n of focusable)n.removeAttribute("tabindex");};
 },[mainRef,studyId]);
}
