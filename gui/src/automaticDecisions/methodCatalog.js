import {METHODS} from "./kernel.js";
// Persistent research IDs are not ordinal display indices. Extended methods
// remain in the catalog but are never injected into the article experiment.
const definitions=[
 [3,"Независимое байесовское объединение","article"],
 [4,"Точечная групповая модель","article"],
 [6,"Структурно-вероятностная интервальная модель","article"],
 [7,"Поточечный минимакс","article"],
 [8,"Бета-биномиальная модель","article"],
 [9,"Робастная покомпонентная модель","article"],
 [10,"Эталон с известным истинным законом","oracle"],
 [11,"Параметрическая модель смеси","article"],
 [12,"Технический фильтр допустимости M6","extended"],
 [13,"Политика с ограничениями на условные ошибки","extended"],
 [14,"Политика с совместными ограничениями","extended"],
 [15,"Совместное управление ИМАС и СМО","extended"]
];
export const METHOD_CATALOG=Object.freeze([...METHODS,...definitions.filter(x=>x[2]==="extended").map(x=>x[0])].map((id,i)=>{
 const [,name,scope]=definitions.find(x=>x[0]===id);
 return Object.freeze({id,name,scope,ordinal:i+1});
}));
export function methodLabel(id){
 const m=METHOD_CATALOG.find(x=>x.id===id);
 return m?m.ordinal+". M"+id+" — "+m.name:"M"+id;
}
export function methodShortLabel(id){const m=METHOD_CATALOG.find(x=>x.id===id);return m?m.ordinal+". M"+id:"M"+id;}

// Per-view row number is not a research ID or the persistent catalog ordinal.
export function comparisonMethods(ids){
 if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw Error("Invalid method list");
 return ids.map((id,i)=>{const entry=METHOD_CATALOG.find(x=>x.id===id);if(!entry)throw Error("Unknown method "+id);return {...entry,rowNumber:i+1};});
}
