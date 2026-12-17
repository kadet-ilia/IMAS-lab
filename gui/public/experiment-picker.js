/* Standalone picker: no Three.js, React, timer or automatic navigation. */
(() => {
  const $=id=>document.getElementById(id);
  const ho=$("handoff"), preview=$("hoPreview"), panel=$("hoArticle"), body=$("hoPaperBody");
  const tiles=[...preview.querySelectorAll(".previewTile[data-experiment]")];
  const theme=globalThis.IMASTheme, records=globalThis.IMAS_EXPERIMENT_CATALOG;
  let mode=theme.read(), selected=null, source=null, restoringFocus=false;
  function element(tag,text,cls){
    const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;
  }
  function updateTheme(next){
    mode=theme.normalize(next)||"emerald";
    for(const tile of tiles)tile.querySelector(".previewOpen").href=theme.workspaceURL(mode,tile.dataset.experiment);
    $("hoTheme").textContent=theme.names[theme.resolve(mode)];
    $("hoHome").href=theme.landingURL(mode);
  }
  function open(id,trigger,explicit=false){
    if(!window.imasCatalogReady)return;
    const record=records.find(item=>item.id===id);
    if(!record)return;
    source=trigger||source;
    if(selected!==id||panel.hidden){
      selected=id;
      const a=record.article, fragment=document.createDocumentFragment();
      fragment.append(element("div",record.id+" / "+a.origin,"paperRef"),element("h3",a.title));
      const dl=element("dl");
      const add=(key,value)=>{if(value)dl.append(element("dt",key),element("dd",value));};
      add("Авторство",a.authors);add("Организация",a.institution);add("Связь с экспериментом",record.scope);add("Методический аппарат",record.method);
      dl.append(element("dt","Оцениваемые показатели"));
      const metrics=element("dd",undefined,"paperMetrics");
      for(const metric of record.metrics)metrics.append(element("span",metric));
      dl.append(metrics);fragment.append(dl);
      fragment.append(element("div","Источник: "+a.source+". "+a.status,"paperSource"));
      body.replaceChildren(fragment);
    }
    panel.hidden=false;
    for(const tile of tiles){const active=tile.dataset.experiment===id;tile.classList.toggle("selected-paper",active);tile.querySelector(".previewInfo").setAttribute("aria-expanded",String(active));}
    if(explicit&&matchMedia("(max-width: 1200px)").matches)panel.scrollIntoView({block:"nearest",behavior:"auto"});
  }
  function close(restore=false){
    panel.hidden=true;selected=null;
    for(const tile of tiles){tile.classList.remove("selected-paper");tile.querySelector(".previewInfo").setAttribute("aria-expanded","false");}
    if(restore&&source){const node=source;source=null;restoringFocus=true;try{node.focus({preventScroll:true});}finally{restoringFocus=false;}}
  }
  for(const tile of tiles){
    const id=tile.dataset.experiment, link=tile.querySelector(".previewOpen"), info=tile.querySelector(".previewInfo");
    tile.addEventListener("pointerenter",event=>{if(event.pointerType!=="touch")open(id,link);});
    tile.addEventListener("focusin",event=>{if(!restoringFocus)open(id,event.target);});
    info.addEventListener("click",()=>open(id,info,true));
    tile.addEventListener("click",event=>{if(window.imasCatalogReady&&!event.target.closest("a,button"))link.click();});
  }
  $("hoArticleClose").addEventListener("click",()=>close(true));
  ho.addEventListener("keydown",event=>{if(event.key==="Escape"&&!panel.hidden){event.preventDefault();close(true);}});
  function show({handoff,direct=false,fallback=false}={}){
    if(window.imasCatalogReady)return;
    window.imasCatalogReady=true;
    document.documentElement.dataset.catalogDirect="true";
    ho.hidden=false;ho.classList.add("live","catalog-ready");preview.classList.add("reveal");
    preview.inert=false;preview.style.pointerEvents="auto";preview.style.opacity="1";preview.style.transform="none";
    for(const tile of tiles){tile.style.opacity="1";tile.style.transform="none";}
    $("hoStatus").setAttribute("aria-hidden","true");$("hoPickerTag").textContent="E1–E6 · ВЫБОР";
    $("hoNote").textContent="Наведите курсор для просмотра статьи. Нажмите на плитку для входа.";
    $("hoProgress").firstElementChild.style.width="100%";$("hoPct").textContent="100%";
    if(direct||fallback){
      $("hoCaption").textContent="SoNS / КАТАЛОГ ИССЛЕДОВАНИЙ";$("hoNumber").textContent="06 / E1–E6";
    }
    // Preserve the actual DOM and the completed canvas. The query enables
    // refresh, Back and direct navigation without replaying the robot.
    const url=new URL(location.href);url.searchParams.set("view","experiments");
    try{history.replaceState(history.state,"",url);}catch{}
    document.title="IMAS CyberSec — Выбор эксперимента";
    updateTheme(mode);
    $("hoPickerHeading").focus({preventScroll:true});
  }
  globalThis.IMASPicker=Object.freeze({show,updateTheme});
  updateTheme(mode);
})();
