import {TRUST_METHOD_IDS} from "./trustMethods.js";

// A duplicate is ambiguous even if both rows carry identical values.
function unique(rows, key) {
  const index = new Map();
  for (const row of rows ?? []) {
    const id = row[key];
    if (id != null) index.set(id, index.has(id) ? null : row);
  }
  return index;
}

export function indexTrace(data) {
  const steps = unique(data?.series, "step");
  const methods = unique(data?.metrics, "method");
  const detection = unique(data?.analytics?.detection_timeline, "step");
  const agents = new Map();
  for (const row of data?.reputation ?? []) {
    if (!agents.has(row.step)) agents.set(row.step, new Map());
    const group = agents.get(row.step);
    group.set(row.agent, group.has(row.agent) ? null : row);
  }
  return {
    step: t => Number.isInteger(t) && !!steps.get(t),
    detection: t => !!steps.get(t) && !!detection.get(t),
    method: id => TRUST_METHOD_IDS.includes(id) && !!methods.get(id),
    observation: (t, id, field) => !!steps.get(t) && Number.isInteger(id) &&
      Number.isFinite(agents.get(t)?.get(id)?.[field]),
    reputation: (t, field) => !!steps.get(t) && !!agents.get(t) &&
      [...agents.get(t).values()].some(row => Number.isFinite(row?.[field])),
  };
}
