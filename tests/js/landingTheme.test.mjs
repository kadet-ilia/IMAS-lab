import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {EXPERIMENT_ROUTES,experimentTabFromSearch} from "../../gui/src/experimentRoutes.js";
import {EXPERIMENT_CATALOG} from "../../gui/src/experimentCatalog.js";
import {STUDY_DEFS} from "../../gui/src/research2027.js";

const code=readFileSync(new URL("../../gui/public/imas-theme.js",import.meta.url),"utf8");
const intro=readFileSync(new URL("../../gui/public/intro.html",import.meta.url),"utf8");
const palette=readFileSync(new URL("../../gui/public/imas-palette.css",import.meta.url),"utf8");

function environment({url="https://test.invalid/intro.html",saved=null,legacy=null,blocked=false,dark=false}={}){
  const storage=new Map();
  if(saved!==null)storage.set("imas.ui.theme",saved);
  if(legacy!==null)storage.set("imas-theme",legacy);
  const c={URL,URLSearchParams,location:new URL(url),document:{documentElement:{dataset:{}}},
    localStorage:{getItem:k=>{if(blocked)throw Error("disabled");return storage.get(k)??null;},setItem:(k,v)=>{if(blocked)throw Error("disabled");storage.set(k,v);}},
    matchMedia:()=>({matches:dark}),history:{state:null,replaceState:(_,__,v)=>{c.location=new URL(v);}}};
  vm.createContext(c);vm.runInContext(code,c);return {c,api:c.IMASTheme,storage};
}
test("five canonical shared palettes and legacy migration",()=>{
  const {api,c,storage}=environment({saved:"aurora"});
  assert.deepEqual(Array.from(api.ids),["obsidian","emerald","neon","light","mono"]);
  assert.equal(api.read(),"emerald");
  api.save(api.read());assert.equal(storage.get(api.key),"emerald");
  for(const id of api.ids){
    assert.equal(api.apply(id),id);assert.equal(c.document.documentElement.dataset.sketch,id);
    assert.equal(c.document.documentElement.dataset.theme,["obsidian","neon"].includes(id)?"dark":"light");
    assert.ok(palette.includes('data-sketch="'+id+'"'));
  }
  assert.equal(api.resolve("system",true),"obsidian");assert.equal(api.resolve("system",false),"light");
  assert.equal(environment({legacy:"light"}).api.read(),"emerald");
});
test("theme persistence, consumed query, and safe same-origin handoff",()=>{
  const {api,c,storage}=environment({url:"https://test.invalid/intro.html?quality=cpu&theme=neon",saved:"mono"});
  assert.equal(api.read(),"neon");assert.equal(api.save(api.read()),true);
  assert.equal(c.location.searchParams.has("theme"),false);assert.equal(c.location.searchParams.get("quality"),"cpu");
  assert.equal(storage.get(api.key),"neon");
  const target=new URL(api.workspaceURL("neon"));
  assert.equal(target.origin,c.location.origin);assert.equal(target.pathname,"/workspace.html");
  assert.equal(target.searchParams.has("workspace"),false);assert.equal(target.searchParams.get("theme"),"neon");
  assert.equal(environment({url:target.href}).api.read(),"neon");
  const fallback=environment({blocked:true});
  assert.equal(fallback.api.save("mono"),false);assert.equal(fallback.c.location.searchParams.get("theme"),"mono");
});
test("the launch directly activates the picker without an intermediate preview",()=>{
  assert.match(intro,/function finishEntry\(\)\{[\s\S]*?window\.IMASPicker\.show\(\{\}\);/);
  assert.doesNotMatch(intro,/runHandoff|handoffVariant|handoffCanvas|ПЕРЕХОД · ПРЕДПРОСМОТР/);
  assert.doesNotMatch(intro,/window\.location\.assign\(detail\.destination\)/);
  assert.match(intro,/window\.IMASPicker\.show\(\{fallback:true\}\)/);
  assert.match(intro,/window\.imasGraphicsReady\(\)/);
  assert.match(intro,/window\.imasGraphicsUnavailable/);
  assert.match(intro,/id="themeToggle"/);
});

test("home destination preserves the active theme without a workspace flag",()=>{
  const {api,c}=environment({url:"https://test.invalid/workspace.html?workspace=1&theme=mono"});
  const target=new URL(api.landingURL("mono"));
  assert.equal(target.origin,c.location.origin);
  assert.equal(target.pathname,"/intro.html");
  assert.equal(target.searchParams.get("theme"),"mono");
  assert.equal(target.searchParams.has("workspace"),false);
  assert.equal(environment({url:target.href}).api.read(),"mono");
});
test("root document routes explicitly before loading any workspace code",()=>{
  const root=readFileSync(new URL("../../gui/index.html",import.meta.url),"utf8");
  const work=readFileSync(new URL("../../gui/workspace.html",import.meta.url),"utf8");
  const script=root.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  assert.doesNotMatch(root,/src="\/src\/(?:entry\.js|main\.jsx)"/);
  assert.match(work,/src="\/src\/entry\.js"/);
  for(const [path,expected] of [
    ["/","/intro.html"],
    ["/index.html","/intro.html"],
    ["/?theme=mono","/intro.html?theme=mono"],
    ["/?workspace=0&theme=neon","/intro.html?theme=neon"],
    ["/?workspace=1","/workspace.html"],
    ["/?workspace=1&theme=mono#test","/workspace.html?theme=mono#test"],
  ]){
    const origin="https://test.invalid";
    let target;
    vm.runInNewContext(script,{URL,location:{href:origin+path,replace:value=>{target=value;}}});
    assert.equal(target,origin+expected,path);
  }
});

test("catalog handoff is same-origin and contains no selected experiment",()=>{
  const {api,c}=environment({url:"https://test.invalid/intro.html?quality=cpu"});
  const catalog=new URL(api.catalogURL("neon"));
  assert.equal(catalog.origin,c.location.origin);
  assert.equal(catalog.pathname,"/intro.html");
  assert.equal(catalog.searchParams.get("view"),"experiments");
  assert.equal(catalog.searchParams.get("theme"),"neon");
  assert.equal(catalog.searchParams.has("experiment"),false);
  assert.match(intro,/window\.imasCatalogURL=\(\)=>theme\.catalogURL\(mode\)/);
  assert.match(intro,/if\(!window\.imasCatalogDirect\)/);
  assert.match(intro,/window\.IMASPicker\.show\(\{direct:true\}\)/);
});
test("all seven catalog entries resolve to the actual workspace tabs",()=>{
  const {api}=environment();
  const expected=["trace","study-uncertainty","study-probgraph","study-petri","study-cascade","study-misinformation","t3"];
  assert.equal(EXPERIMENT_CATALOG.length,7);
  assert.deepEqual(EXPERIMENT_ROUTES.map(x=>x.tab),expected);
  for(const [i,item] of EXPERIMENT_CATALOG.entries()){
    assert.equal(item.id,"E"+(i+1));
    assert.equal(item.tab,expected[i]);
    assert.ok(item.article.title.length>50);
    assert.ok(item.article.authors);
    assert.ok(item.article.source);
    assert.ok(item.metrics.length>=3);
    const target=new URL(api.workspaceURL("mono",item.id));
    assert.equal(target.pathname,"/workspace.html");
    assert.equal(target.searchParams.get("theme"),"mono");
    assert.equal(experimentTabFromSearch(target.search),item.tab);
    if(item.tab.startsWith("study-"))assert.equal(item.article.title,STUDY_DEFS.find(d=>"study-"+d.id===item.tab).title);
  }
  assert.deepEqual(EXPERIMENT_CATALOG.map(x=>x.article.authors.split("; ").map(a=>a.replace(/^ктн /,"").split(" ")[0])),[
    ["Ушаков","Трофимова"],["Ушаков","Подшибякин"],["Ушаков"],
    ["Ушаков","Харжевская","Егоров"],["Ушаков"],["Ушаков","Харжевская","Егоров"],["Ушаков"]
  ]);
  assert.match(EXPERIMENT_CATALOG[6].article.source,/004\.056:004\.89/);
  assert.match(EXPERIMENT_CATALOG[6].article.title,/^Метод статистически обоснованного управления доверием/);
  assert.match(EXPERIMENT_CATALOG[0].article.source,/ИМАС_2_2026/);
  for(const query of ["","?experiment=E8","?experiment=study-petri","?experiment=E2&experiment=E3","?experiment=https://example.com"])assert.equal(experimentTabFromSearch(query),"trace");
  assert.equal(new URL(api.workspaceURL("light","https://example.com")).searchParams.has("experiment"),false);
});

test("study metadata comes from the same article as the experiment picker",()=>{
  for(const study of STUDY_DEFS){
    const {article}=EXPERIMENT_CATALOG.find(x=>x.tab==="study-"+study.id);
    for(const field of ["title","authors","origin"])assert.equal(study[field],article[field],study.id);
  }
  assert.ok(intro.indexOf("/experiment-picker-data.js")>=0);
  assert.ok(intro.indexOf("/experiment-picker-data.js")<intro.indexOf("/experiment-picker.js"));
});
test("the actual animation overlay has seven navigable experiment tiles",()=>{
  const matches=[...intro.matchAll(/class="previewTile" data-experiment="(E[1-7])"/g)];
  assert.deepEqual(matches.map(x=>x[1]),EXPERIMENT_ROUTES.map(x=>x.id));
  for(const item of EXPERIMENT_ROUTES){
    assert.ok(intro.includes('href="/workspace.html?experiment='+item.id+'"'));
    assert.ok(intro.includes('aria-label="О статье '+item.id+'"'));
  }
  assert.match(intro,/id="hoArticle" hidden/);
  assert.match(intro,/id="hoPreview" inert/);
  const controller=readFileSync(new URL("../../gui/public/experiment-picker.js",import.meta.url),"utf8");
  assert.doesNotMatch(controller,/location\.(?:assign|replace)\(/);
  assert.match(controller,/history\.replaceState/);
  assert.match(controller,/preview\.inert=false/);
});

test("article picker presents objective and publication details, not deprecated sections",()=>{
 const controller=readFileSync(new URL("../../gui/public/experiment-picker.js",import.meta.url),"utf8");
 for(const name of ["paperRef","paperSource","Связь с экспериментом","Оцениваемые показатели"])assert.ok(!controller.includes(name),name);
 for(const name of ["Цель исследования","Реквизиты публикации"])assert.ok(controller.includes(name),name);
 for(const item of EXPERIMENT_CATALOG){assert.ok(item.objective);assert.ok(item.article.publication);}
});
test("workbench color roles have one owner and cannot revert to generic dark teal",()=>{
 const files=["../../gui/src/workbench.css","../../gui/src/lab.css"];
 for(const path of files)assert.doesNotMatch(readFileSync(new URL(path,import.meta.url),"utf8"),/--wb-(?:accent|selection|bg|surface|focus)\s*:/);
 assert.match(palette,/--wb-accent:var\(--accent\)/);
 assert.match(palette,/--wb-selection:var\(--accent\)/);
 assert.match(palette,/--wb-bg:var\(--bg-deep\)/);
});

test("five carousel layouts produce finite, bounded cyclic positions",()=>{
 const src=readFileSync(new URL("../../gui/public/experiment-carousel.js",import.meta.url),"utf8");
 const ctx={};vm.runInNewContext(src,ctx);const api=ctx.IMASCarousel;
 assert.deepEqual(Array.from(api.variants),["rail","orbital","coverflow","drum","helix"]);
 for(const kind of api.variants){
  assert.ok(intro.includes('value="'+kind+'"'));
  for(const [w,h] of [[320,180],[500,280],[800,480],[1280,650]])for(let p=-7;p<7;p+=.25)for(let i=0;i<7;i++)for(const tilt of [0,.5,1]){
    const g=api.geometry(kind,i,p,w,h,tilt),repeat=api.geometry(kind,i,p+7,w,h,tilt);
    assert.ok(Object.values(g).every(Number.isFinite));
    assert.ok(g.k>0&&g.opacity>=0&&g.opacity<=1&&g.x>=0&&g.x<=w&&g.y>=0&&g.y<=h);
    for(const key of ["x","y","k","rot","roll","opacity"])assert.ok(Math.abs(g[key]-repeat[key])<1e-8,kind+" "+key);
  }
  const front=api.geometry(kind,0,0,800,480,0);
  assert.equal(front.k,1);
 }
 assert.equal(api.nearest(-1),6);
 assert.equal(api.nearest(7),0);
 assert.equal(api.delta(0,6),1);
});
test("carousel controls and neural field are present without replacing the handoff document",()=>{
 const src=readFileSync(new URL("../../gui/public/experiment-picker.js",import.meta.url),"utf8");
 assert.match(intro,/id="pickerVariant"/);
 assert.match(intro,/id="pickerNeurons"/);
 assert.match(intro,/id="pickerOpenExperiment"/);
 assert.match(src,/field\.start\(\)/);
 assert.match(src,/imas\.ui\.carousel/);
 assert.match(src,/pointerenter/);
 assert.doesNotMatch(src,/panel\.hidden=true/);
});
