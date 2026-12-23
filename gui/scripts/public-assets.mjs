import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";

const root=new URL("../dist-public/",import.meta.url);
const file=new URL("intro.html",root);
const picker={};
vm.runInNewContext(readFileSync(new URL("experiment-picker-data.js",root),"utf8"),picker);
const ids=Array.from(picker.IMAS_EXPERIMENT_CATALOG,item=>item.id);
assert.deepEqual(ids,["E1","E2"]);
// The static fallback also has to be safe before any carousel scripts run.
const html=readFileSync(file,"utf8").split("\n").filter(line=>{
  const id=line.match(/data-experiment="([^"]+)"/)?.[1];
  return !id||ids.includes(id);
}).join("\n").replaceAll("E1–E7","E1–E2").replaceAll("01 / 07","01 / 02");
assert.deepEqual([...html.matchAll(/data-experiment="([^"]+)"/g)].map(m=>m[1]),ids);
assert.doesNotMatch(html,/experiment=E[3-7]/);
writeFileSync(file,html);
