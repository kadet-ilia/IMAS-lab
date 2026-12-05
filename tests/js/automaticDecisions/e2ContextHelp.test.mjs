import test from "node:test";
import assert from "node:assert/strict";
import {COMPARISON_METRICS,metricExplanation,e2Help,EFFICIENCY_HELP_SECTIONS} from "../../../gui/src/automaticDecisions/e2HelpCatalog.js";
test("Efficiency comparison catalog has nine stable distinct indicators",()=>{
 assert.deepEqual(Object.keys(COMPARISON_METRICS),["loss","coverage","miss","false","escalation","correct_auto","error_given_auto","miss_given_threat","false_given_no_threat"]);
 for(const k of Object.keys(COMPARISON_METRICS)){const m=COMPARISON_METRICS[k];assert.ok(m.definition&&m.formula&&m.unit&&m.direction);assert.match(metricExplanation(k),/Единицы:/);}
 assert.equal(metricExplanation("unknown"),null);
});
test("Masses and conditional rates retain distinct denominators and undefined automation error",()=>{
 assert.notEqual(COMPARISON_METRICS.miss.unit,COMPARISON_METRICS.miss_given_threat.unit);
 assert.notEqual(COMPARISON_METRICS.false.unit,COMPARISON_METRICS.false_given_no_threat.unit);
 assert.match(metricExplanation("miss_given_threat"),/miss\/π/);
 assert.match(metricExplanation("false_given_no_threat"),/false\/\(1−π\)/);
 assert.match(metricExplanation("error_given_auto"),/γ=0.*не определён/);
 assert.match(metricExplanation("escalation"),/без универсального предпочтения/);
});
test("Context selectors do not imply recomputation; specialized parameters have grounded definitions",()=>{
 for(const key of ["Показатель сравнительных графиков","Метод KPI","Автоматический FN","Защитная доля сбалансированного закона","Вероятность угрозы в предложении","Поиск разбиения","Источник автоматизации","Внешний FP оператора"]){const v=e2Help(key,{kind:"parameter"});assert.equal(v.quality,"definition",key);assert.ok(v.text.length>30);}
 assert.match(e2Help("Показатель сравнительных графиков").text,/Не меняет параметры/);
 assert.equal(e2Help("M — наблюдений на условный закон",{kind:"parameter",note:"Первичные частоты"}).text,"Первичные частоты");
 assert.equal(e2Help("Неизвестный термин").quality,"contextual");
 assert.equal(e2Help(""),null);
});
test("Efficiency help contains all five research routes and interpretation limitations",()=>{
 assert.equal(EFFICIENCY_HELP_SECTIONS.length,7);
 const all=JSON.stringify(EFFICIENCY_HELP_SECTIONS);
 for(let i=1;i<=5;i++)assert.ok(all.includes("A1."+i));
 assert.match(all,/не является внедряемой|не для рабочего алгоритма/);
 assert.match(all,/эксплуатационн/);
 assert.equal(EFFICIENCY_HELP_SECTIONS.find(s=>s.id==="efficiency-view").terms.length,9);
});
