/* Interactive picker shown directly after the launch or via the catalog URL. */
(() => {
  const $=id=>document.getElementById(id);
  const ho=$("handoff"),preview=$("hoPreview"),panel=$("hoArticle"),body=$("hoPaperBody"),scene=$("pickerScene"),rail=$("pickerRail");
  const tiles=[...preview.querySelectorAll(".previewTile[data-experiment]")];
  const theme=globalThis.IMASTheme,records=globalThis.IMAS_EXPERIMENT_CATALOG,api=globalThis.IMASCarousel;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const field=api.neuralField($("pickerNeurons"),ho,reduced);
  let mode=theme.read(), selected=null,kind="rail",pos=0,target=0,tilt=0,tiltTarget=0,raf=0,last=0,drag=null,suppress=0,wheelTimer,front=0;
  let stored;try{stored=localStorage.getItem("imas.ui.carousel");}catch{}
  if(api.variants.includes(stored))kind=stored;
  const shapes=[
    '<path d="M20 85V16M20 85h160" opacity=".4"/><path d="M20 71 42 57 66 66 90 30 112 44 138 23 168 13" stroke-width="2.5"/><path d="M20 76 42 72 66 49 90 55 112 35 138 39 168 22" stroke-dasharray="5 5" opacity=".45"/><circle cx="90" cy="30" r="3" fill="currentColor"/><circle cx="168" cy="13" r="4" fill="currentColor"/>',
    '<path d="M22 20 80 50 22 80M80 50l70-30M80 50l70 30M80 50h100"/><g fill="var(--bg-panel-solid)"><circle cx="22" cy="20" r="9"/><circle cx="22" cy="80" r="9"/><circle cx="80" cy="50" r="15"/><rect x="141" y="10" width="19" height="19" rx="4"/><rect x="141" y="70" width="19" height="19" rx="4"/><circle cx="180" cy="50" r="7"/></g>',
    '<path d="M26 30 82 15 145 22 175 66 102 82 38 76 26 30 102 82 82 15 175 66M145 22 38 76"/><g fill="var(--bg-panel-solid)"><circle cx="26" cy="30" r="7"/><circle cx="82" cy="15" r="9"/><circle cx="145" cy="22" r="7"/><circle cx="175" cy="66" r="10"/><circle cx="102" cy="82" r="7"/><circle cx="38" cy="76" r="6"/></g>',
    '<circle cx="30" cy="50" r="18"/><circle cx="30" cy="50" r="5" fill="currentColor"/><path d="M48 50h39m22 0h38M78 43l9 7-9 7m60-14 9 7-9 7"/><rect x="87" y="28" width="22" height="44" rx="2"/><circle cx="165" cy="50" r="18"/><path d="M30 32V12h135v20" opacity=".5"/>',
    '<g fill="var(--bg-elevated)"><rect x="14" y="12" width="40" height="31" rx="4"/><rect x="80" y="34" width="40" height="31" rx="4"/><rect x="146" y="56" width="40" height="31" rx="4"/></g><path d="M54 27h13v23h13m40 0h13v22h13" stroke-width="3"/><g fill="currentColor"><circle cx="34" cy="27" r="5"/><circle cx="100" cy="49" r="5"/><circle cx="166" cy="71" r="5"/></g>',
    '<rect x="14" y="12" width="172" height="76" rx="5" opacity=".4"/><path d="M18 53h21l11-29 17 52 16-45 14 29 18-22 13 13h54" stroke-width="2.5"/><path d="M18 49h164" stroke-dasharray="3 4" opacity=".5"/><circle cx="50" cy="24" r="5" fill="currentColor"/>',
    '<path d="M20 84H180M20 44H180" stroke-dasharray="4 4"/><path d="M46 81V60M94 81V46M142 81V18" stroke-width="20"/><path d="M128 25l14-13 14 13" stroke-width="3"/>'
  ];
  function element(tag,text,cls){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
  function updateTheme(next){
    mode=theme.normalize(next)||"emerald";
    for(const tile of tiles)tile.querySelector(".previewOpen").href=theme.workspaceURL(mode,tile.dataset.experiment);
    $("hoTheme").textContent=theme.names[theme.resolve(mode)];
    $("hoHome").href=theme.landingURL(mode);
    if(selected)$("pickerOpenExperiment").href=theme.workspaceURL(mode,selected);
    field.refresh();
  }
  function open(id){
    if(!window.imasCatalogReady)return;
    const record=records.find(item=>item.id===id);if(!record)return;
    if(selected!==id||panel.hidden){
      selected=id;
      const a=record.article, fragment=document.createDocumentFragment();
      fragment.append(element("h3",a.title));
      const dl=element("dl"),add=(key,value)=>{if(value)dl.append(element("dt",key),element("dd",value));};
      add("Авторство",a.authors);add("Организация",a.institution);
      add("Цель исследования",record.objective);add("Методический аппарат",record.method);
      add("Реквизиты публикации",a.publication);
      fragment.append(dl);body.replaceChildren(fragment);body.scrollTop=0;
    }
    panel.hidden=false;$("pickerPaperId").textContent=id+" / "+String(tiles.length).padStart(2,"0");
    $("pickerOpenExperiment").href=theme.workspaceURL(mode,id);
    for(const tile of tiles){const active=tile.dataset.experiment===id;tile.classList.toggle("selected-paper",active);tile.querySelector(".previewInfo").setAttribute("aria-expanded",String(active));}
  }
  function step(d){target=Math.round(target)+d;open(tiles[api.nearest(target)].dataset.experiment);wake();}
  function go(i){target+=api.delta(i,target);target=Math.round(target);open(tiles[i].dataset.experiment);wake();}
  function choose(v){
    if(!api.variants.includes(v))return;
    kind=v;scene.dataset.variant=v;$("pickerVariant").value=v;tiltTarget=0;
    $("pickerTilt").setAttribute("aria-pressed","false");
    try{localStorage.setItem("imas.ui.carousel",v);}catch{}
    wake();
  }
  const dots=tiles.map((tile,i)=>{
    const dot=element("button",tile.dataset.experiment);dot.type="button";dot.setAttribute("aria-label","Выбрать "+tile.dataset.experiment);dot.onclick=()=>go(i);$("pickerDots").append(dot);
    const link=tile.querySelector(".previewOpen"),graphic=element("div",undefined,"pickerGraphic");
    graphic.innerHTML='<svg viewBox="0 0 200 100" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M0 25h200M0 50h200M0 75h200M50 0v100M100 0v100M150 0v100" opacity=".14"/>'+shapes[i]+'</svg>';
    link.insertBefore(graphic,link.querySelector("strong"));
    tile.addEventListener("pointerenter",e=>{if(e.pointerType!=="touch"&&!drag)open(tile.dataset.experiment);});
    link.addEventListener("focus",()=>{if(window.imasCatalogReady){go(i);}});
    link.addEventListener("click",e=>{
      if(!window.imasCatalogReady||performance.now()<suppress){e.preventDefault();return;}
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      // The front card opens directly, a side card becomes the front card.
      if(api.nearest(target)!==i){e.preventDefault();go(i);}
    });
    tile.querySelector(".previewInfo").onclick=()=>go(i);
    return dot;
  });
  const ellipse=(x,y,rx,ry,cls="")=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+Math.max(1,rx)+'" ry="'+Math.max(1,ry)+'" class="'+cls+'"/>';
  function render(){
    if(!window.imasCatalogReady)return;
    const w=scene.clientWidth,h=scene.clientHeight;if(!w||!h)return;
    const cx=w/2,cy=h/2,r=Math.max(1,(w-Math.max(132,Math.min(238,w*.34)))*.44),ry=h*(.09+.14*Math.max(0,Math.min(1,tilt)));
    const line=(d,cls="")=>'<path d="'+d+'" class="'+cls+'"/>';
    let paths="";
    if(kind==="rail"||kind==="orbital"){
      const y=kind==="rail"?h*.25:h*.46;
      paths+=ellipse(cx,y,r,ry);
      if(kind==="orbital")paths+=ellipse(cx,y,r*.84,ry*.80,"fine")+ellipse(cx,y,r*1.08,ry*1.15,"fine");
      for(let j=0;j<72;j++){const a=j*Math.PI/36;paths+='<circle cx="'+(cx+Math.sin(a)*r)+'" cy="'+(y+Math.cos(a)*ry)+'" r="'+(j%6===0?2.1:1)+'"/>';}
      if(kind==="rail"){
        for(let i=0;i<tiles.length;i++){const g=api.geometry(kind,i,pos,w,h,tilt);paths+=line("M"+g.x+" "+g.hook+"V"+(g.y-g.bh*g.k/2+3),"fine");}
      }
    }else if(kind==="coverflow"){
      paths+=line("M"+w*.06+" "+h*.82+"Q"+cx+" "+h*(.94+.08*tilt)+" "+w*.94+" "+h*.82)+line("M"+w*.06+" "+h*.86+"H"+w*.94,"fine");
    }else if(kind==="drum"){
      paths+=ellipse(cx,cy,w*.30,h*(.41-.08*tilt),"fine")+ellipse(cx,cy,w*.35,h*(.45-.08*tilt))+line("M"+w*.05+" "+cy+"H"+w*.95,"fine");
    }else{
      for(let k=0;k<2;k++){let d="";for(let j=0;j<=96;j++){const a=j/96*Math.PI*4+k*Math.PI;d+=(j?"L":"M")+(cx+Math.sin(a)*r*.90)+" "+(h*.10+j/96*h*.80+Math.cos(a)*(12+tilt*24));}paths+=line(d,k?"fine":"");}
    }
    rail.setAttribute("viewBox","0 0 "+w+" "+h);rail.innerHTML=paths;
    const next=api.nearest(pos);
    if(next!==front){front=next;open(tiles[front].dataset.experiment);}
    tiles.forEach((tile,i)=>{
      const g=api.geometry(kind,i,pos,w,h,tilt),active=i===front;
      tile.style.width=g.bw+"px";tile.style.height=g.bh+"px";
      tile.style.transform="translate3d("+(g.x-g.bw/2)+"px,"+(g.y-g.bh/2)+"px,0) rotateZ("+g.roll+"deg) rotateY("+g.rot+"deg) scale("+g.k+")";
      tile.style.opacity=g.opacity;tile.style.zIndex=String(10+Math.round(g.z*30));
      // Rear cards are decorative until rotated forward. Dots expose all experiments.
      const reachable=active||(kind==="coverflow"?Math.abs(g.d)<1.6:g.front>.56);
      tile.style.pointerEvents=reachable?"auto":"none";
      const link=tile.querySelector(".previewOpen");link.tabIndex=active?0:-1;
      if(active)link.setAttribute("aria-current","true");else link.removeAttribute("aria-current");
      tile.classList.toggle("pickerFront",active);
      dots[i].setAttribute("aria-pressed",String(active));
    });
    $("hoNumber").textContent=String(front+1).padStart(2,"0")+" / "+String(tiles.length).padStart(2,"0");
    scene.dataset.renderedVariant=kind;scene.dataset.renderedSize=w+"x"+h;
  }
  function frame(t){raf=0;const dt=last?Math.min(.08,(t-last)/1000):.016;last=t;const k=reduced.matches?1:1-Math.exp(-dt*9);pos+=(target-pos)*k;tilt+=(tiltTarget-tilt)*k;if(Math.abs(target-pos)<.001)pos=target;if(Math.abs(tiltTarget-tilt)<.001)tilt=tiltTarget;render();if(pos!==target||tilt!==tiltTarget)wake();else{pos=api.mod(pos);target=pos;last=0;}}
  function wake(){if(window.imasCatalogReady&&!raf)raf=requestAnimationFrame(frame);}
  $("pickerVariant").addEventListener("change",e=>choose(e.target.value));
  $("pickerPrev").onclick=()=>step(-1);$("pickerNext").onclick=()=>step(1);
  function toggleTilt(){tiltTarget=tiltTarget>.2?0:1;$("pickerTilt").setAttribute("aria-pressed",String(tiltTarget>.2));wake();}
  $("pickerTilt").onclick=toggleTilt;
  scene.addEventListener("wheel",e=>{if(!window.imasCatalogReady||e.ctrlKey)return;e.preventDefault();const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;target+=Math.max(-1.5,Math.min(1.5,d*(e.deltaMode===1?32:e.deltaMode===2?scene.clientHeight:1)/210));clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>{target=Math.round(target);wake();},150);wake();},{passive:false});
  scene.addEventListener("pointerdown",e=>{if(!window.imasCatalogReady||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,p:target,t:tiltTarget,moved:false};});
  scene.addEventListener("pointermove",e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)>6){drag.moved=true;scene.setPointerCapture(e.pointerId);}if(drag.moved){target=drag.p-dx/Math.max(90,scene.clientWidth*.22);tiltTarget=Math.max(0,Math.min(1,drag.t+dy/220));wake();}});
  function release(e){if(!drag||drag.id!==e.pointerId)return;if(drag.moved){suppress=performance.now()+350;target=Math.round(target);wake();}$("pickerTilt").setAttribute("aria-pressed",String(tiltTarget>.2));drag=null;}
  scene.addEventListener("pointerup",release);scene.addEventListener("pointercancel",release);scene.addEventListener("lostpointercapture",release);
  ho.addEventListener("keydown",e=>{if(!window.imasCatalogReady||e.target.matches("select,input,textarea"))return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();step(e.key==="ArrowLeft"?-1:1);}else if(e.key==="ArrowUp"||e.key==="ArrowDown"){if(scene.contains(e.target)){e.preventDefault();toggleTilt();}}});
  new ResizeObserver(wake).observe(scene);
  reduced.addEventListener("change",wake);
  function show(){
    if(window.imasCatalogReady)return;
    window.imasCatalogReady=true;
    document.documentElement.dataset.catalogDirect="true";
    ho.hidden=false;ho.classList.add("live","catalog-ready","carousel-ready");preview.classList.add("reveal");
    preview.inert=false;preview.style.pointerEvents="auto";preview.style.opacity="1";preview.style.transform="none";
    ho.querySelector(".pickerTopControls").hidden=false;ho.querySelector(".pickerNav").hidden=false;
    scene.tabIndex=0;
    $("hoPickerTag").textContent="E1–E7 · ВЫБОР";
    $("hoNote").textContent="Колесо / перетаскивание · щелчок по центральной карточке — вход";
    const url=new URL(location.href);url.searchParams.set("view","experiments");
    try{history.replaceState(history.state,"",url);}catch{}
    document.title="IMAS CyberSec — Выбор эксперимента";
    choose(kind);open(tiles[0].dataset.experiment);updateTheme(mode);field.start();render();wake();
    $("hoPickerHeading").focus({preventScroll:true});
  }
  globalThis.IMASPicker=Object.freeze({show,updateTheme,stats:()=>({variant:kind,front:api.nearest(pos),selected,settled:Math.abs(pos-target)<.001&&Math.abs(tilt-tiltTarget)<.001,field:field.stats?.()})});
  updateTheme(mode);
})();
