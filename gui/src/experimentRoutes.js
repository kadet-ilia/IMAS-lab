// Shared IDs and labels for the experiment selector and workspace.
export const EXPERIMENT_ROUTES = Object.freeze([
  {id:"E1",tab:"trace",label:"Расчет доверия"},
  {id:"E2",tab:"study-uncertainty",label:"Автоматические решения"},
  {id:"E3",tab:"study-probgraph",label:"Коллективное решение"},
  {id:"E4",tab:"study-petri",label:"Опасные состояния"},
  {id:"E5",tab:"study-cascade",label:"Каскадные последствия"},
  {id:"E6",tab:"study-misinformation",label:"Нарушение коллективного решения"},
  {id:"E7",tab:"t3",label:"Механизм доверия"},
].map(Object.freeze));

export function experimentTabFromSearch(search="") {
  const values=new URLSearchParams(search).getAll("experiment");
  return values.length===1 ? EXPERIMENT_ROUTES.find(item=>item.id===values[0])?.tab ?? "trace" : "trace";
}
