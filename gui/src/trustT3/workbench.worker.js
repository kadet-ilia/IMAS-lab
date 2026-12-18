import { runExperiment } from "./experiments.js";
self.onmessage = ({ data }) => {
  try {
    const result = runExperiment(data, (completed, total) =>
      self.postMessage({ progress: { completed, total, percent: (100 * completed) / total } }),
    );
    self.postMessage({ ok: true, result });
  } catch (e) {
    self.postMessage({ ok: false, error: String(e?.message ?? e) });
  }
};
