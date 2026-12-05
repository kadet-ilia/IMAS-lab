import React from "react";
import {ExperimentPanel} from "../ExperimentLayout.jsx";
export function SeriesProtocolPanel({protocol:p}){
 if(p.phase==="idle")return null;
 return <ExperimentPanel researchRole="conclusion" title="Протокол полноты и границ выводов" subtitle="Только текущая расчётная серия">
 <div data-testid="p2-series-protocol" data-phase={p.phase} data-completed={p.completed} data-planned={p.planned??""}>
 <p><strong>{p.complete?"Итоговая серия":p.phase==="invalid"?"Несогласованный результат":"Предварительная / незавершённая серия"}</strong> · {p.completed} / {p.planned??"—"} {p.unit==="synthetic_dataset"?"синтетических наборов":"расчётных единиц"}.</p>
 {[...p.findings,...(p.observed??[])].map(f=><div key={f.id} data-finding={f.id} data-status={f.status}><strong>{f.statement}</strong><p>{f.detail}</p></div>)}
 </div></ExperimentPanel>;
}
