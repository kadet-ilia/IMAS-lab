// R3: scientific ownership and UI routing, separate from numerical identity.
const route=(id,title,runner,preset={},extra={})=>Object.freeze({id,title,runner,preset:Object.freeze(preset),...extra});
const area=(id,title,routes)=>Object.freeze({id,title,routes:Object.freeze(routes)});
export const SENSITIVITY_OWNERS=Object.freeze({
 A1:Object.freeze(["alternatives","riskBounds","safeDecision","eventCertificates","jointSafe"]),
 A2:Object.freeze(["grid","tornado","two","factorialP2","sobol","morris","globalP2","dependentP2","interaction","interactionRegions","exactInteraction","pairedInteraction","tensorInteraction","jointInteraction","scale","scenarioP2"]),
 A3:Object.freeze(["families","priorShift","hierarchy","mnarTransport","robustSources"])
});
export const E2_AREAS=Object.freeze([
 area("A1","Эффективность решений",[
  route("A1.1","Точное сравнение методов","general"),
  route("A1.2","Сравнение при равной автоматизации","general",{series:"matched"}),
  route("A1.3","Монте-Карло","mc"),
  route("A1.4","Исследование редких ошибок","mcExtended",{mcVariant:"rare"}),
  route("A1.5","Альтернативные политики и безопасный допуск","sensitivity",{experiment:"alternatives"},{allowedExperiments:SENSITIVITY_OWNERS.A1})
 ]),
 area("A2","Чувствительность",[
  route("A2.1","Локальная чувствительность","sensitivity",{}, {allowedExperiments:SENSITIVITY_OWNERS.A2}),
  route("A2.2","Глобальная чувствительность","sensitivity",{experiment:"sobol"},{allowedExperiments:SENSITIVITY_OWNERS.A2}),
  route("A2.3","Факторные взаимодействия","sensitivity",{experiment:"interaction"},{allowedExperiments:SENSITIVITY_OWNERS.A2}),
  route("A2.4","Выявление закономерностей","patterns")
 ]),
 area("A3","Робастность",[
  route("A3.1","Стресс-тестирование","robustness"),
  route("A3.2","Робастные границы","robustness",{stress:"dependenceRobust"}),
  route("A3.3","Нарушение предпосылок и неполные наблюдения","data",{}, {dataRole:"missing"}),
  route("A3.4","Запас безопасности и составные нарушения","robustness",{stress:"compoundP2"}),
  route("A3.5","Робастная калибровка и идентификация","sensitivity",{experiment:"families"},{allowedExperiments:SENSITIVITY_OWNERS.A3})
 ]),
 area("A4","Динамика и устойчивость",[
  route("A4.1","Устойчивость по Ляпунову","stability"),
  route("A4.2","Адаптация к изменению закона","dynamics"),
  route("A4.3","Восстановление после возмущения","dynamics",{experiment:"monitor"}),
  route("A4.4","Последовательные решения","dynamics",{experiment:"sequential"})
 ]),
 area("A5","Оптимизация",[
  route("A5.1","Оптимизация параметров","optimization"),
  route("A5.2","Структурная оптимизация","optimization",{experiment:"structure"}),
  route("A5.3","Выявление информационных групп","data",{dataKind:"observations",calibrationMode:"complete",discoverGroups:true},{dataRole:"grouping"}),
  route("A5.4","Совместная робастная оптимизация","optimization",{experiment:"jointP2"})
 ]),
 area("A6","Оперативность и СМО",[
  route("A6.1","Стационарная СМО","queue",{queueExperiment:"stationary"}),
  route("A6.2","Нестационарная СМО","queue",{queueExperiment:"closed"}),
  route("A6.3","Операторы и динамический резерв","queue",{queueExperiment:"heterogeneous"}),
  route("A6.4","Совместное управление ИМАС и СМО","queue",{queueExperiment:"joint"})
 ])
]);
export const E2_SERVICES=Object.freeze([route("batch","Серии экспериментов","batch"),route("verification","Верификация и исторические свидетельства","verification")]);
export const DEFAULT_AREA="A1";
export const areaById=id=>E2_AREAS.find(a=>a.id===id);
export const routeById=(areaId,id)=>areaById(areaId)?.routes.find(r=>r.id===id);
export const serviceById=id=>E2_SERVICES.find(r=>r.id===id);
export function resolveNavigation(areaId,routeId,serviceId=""){
 const a=areaById(areaId);
 if(!a)throw Error("Неизвестное научное направление E2");
 const selected=routeById(areaId,routeId);
 if(!selected)throw Error("Исследование не относится к выбранному направлению");
 const active=serviceId?serviceById(serviceId):selected;
 if(!active)throw Error("Неизвестная служебная операция E2");
 return {area:a,selected,active,service:!!serviceId};
}
// Ownership of historical studies, not new experiment IDs or acceptance claims.
export const E2_STAGE_AREAS=Object.freeze({
 A1:Object.freeze([1,10,17,30,36,37,42,49]),
 A2:Object.freeze([2,20,32,43]),
 A3:Object.freeze([3,7,18,21,22,38,39,40,41]),
 A4:Object.freeze([5,13,14,23,25,26,27,28,44,46,47]),
 A5:Object.freeze([4,11,12,24,45]),
 A6:Object.freeze([6,15,16,29,48]),
 shared:Object.freeze([9,19,31,33,35]),
 archive:Object.freeze([8,34]),
 mixed:Object.freeze([50])
});
export const stageArea=n=>Object.keys(E2_STAGE_AREAS).find(k=>E2_STAGE_AREAS[k].includes(n))??null;
