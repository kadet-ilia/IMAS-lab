import assert from "node:assert/strict";
import {E2_AREAS,SENSITIVITY_OWNERS} from "../../gui/src/automaticDecisions/researchNavigation.js";
const oldModes={"Общее":"A1.1","Монте-Карло":"A1.3","Чувствительность":"A2.1","Робастность":"A3.1","Данные":"A3.3","Устойчивость":"A4.1","Динамика":"A4.2","Оптимизация":"A5.1","СМО":"A6.1","Анализ закономерностей":"A2.4"};
const services={"Серии экспериментов":"batch","Верификация":"verification"};
async function legacyPresentation(page,detailed){
 if(!detailed)return;
 const button=page.getByRole('button',{name:'Подробный режим',exact:true});
 if(await button.count()&&await button.getAttribute('aria-pressed')!=='true')await button.click();
}
export async function selectE2Route(page,id,{detailed=true}={}){
 const area=E2_AREAS.find(a=>a.routes.some(r=>r.id===id));assert.ok(area,id);
 const group=page.getByRole("group",{name:"Режим эксперимента",exact:true});
 const main=group.locator('[data-e2-area="'+area.id+'"]');
 const shared=page.getByRole("combobox",{name:"Общие службы E2",exact:true});
 const selection=page.getByRole("combobox",{name:"Исследование E2",exact:true});
 if(await main.getAttribute("aria-pressed")!=="true")await main.click();
 if(await shared.inputValue()!=="")await shared.selectOption("");
 if(await selection.inputValue()!==id)await selection.selectOption(id);
 await page.locator('[data-e2-active="'+id+'"]').waitFor();
 await legacyPresentation(page,detailed);
}
export async function selectE2Service(page,id,{detailed=true}={}){
 const select=page.getByRole("combobox",{name:"Общие службы E2",exact:true});
 if(await select.inputValue()!==id)await select.selectOption(id);
 await page.locator('[data-e2-active="'+id+'"]').waitFor();
}
export async function selectE2Mode(page,name){
 if(services[name])return selectE2Service(page,services[name]);
 assert.ok(oldModes[name],name);
 await selectE2Route(page,oldModes[name]);
 // A1.3 has a native secondary classic/extended MC selector; old tests expect classic on entry.
 if(name==="Монте-Карло"&&await page.locator('[data-e2-runner="mcExtended"]').count())await page.getByRole("button",{name:"Классический Монте-Карло S1–S8",exact:true}).click();
}
export async function selectE2Analysis(page,experiment){
 const owner=Object.keys(SENSITIVITY_OWNERS).find(k=>SENSITIVITY_OWNERS[k].includes(experiment));assert.ok(owner,experiment);
 const select=page.getByRole("combobox",{name:"Вид анализа",exact:true});
 const option=select.locator('option[value="'+experiment+'"]');
 if(!await option.count())await selectE2Route(page,{A1:"A1.5",A2:"A2.1",A3:"A3.5"}[owner]);
 if(await select.inputValue()!==experiment)await select.selectOption(experiment);
}
