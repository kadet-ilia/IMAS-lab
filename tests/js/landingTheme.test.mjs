import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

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
test("the preserved scene contains a post-handoff navigation and explicit graphics fallback",()=>{
  assert.match(intro,/runHandoff\(run\.handoff,\(\)=>\{/);
  assert.match(intro,/window\.location\.assign\(detail\.destination\)/);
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
