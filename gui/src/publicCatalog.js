// Vite injects only the records allowed for publication.
export const EXPERIMENT_CATALOG = Object.freeze(__PUBLISHED_CATALOG__);
export const EXPERIMENT_ROUTES = EXPERIMENT_CATALOG;
export function experimentById(id) {
  const item=EXPERIMENT_CATALOG.find(record=>record.id===id);
  if(!item) throw new Error("Unknown experiment "+id);
  return item;
}
export function experimentTabFromSearch(search) {
  const ids=new URLSearchParams(search).getAll("experiment");
  return ids.length===1 ? EXPERIMENT_ROUTES.find(item=>item.id===ids[0])?.tab ?? "trace" : "trace";
}
