import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { appendFileSync, readFileSync, existsSync } from "node:fs";
import { planPaper, runPaperTask } from "../../gui/src/trustT3/paper.js";
if (isMainThread) {
  const [file, count = "4", which = "all"] = process.argv.slice(2);
  if (!file || !Number.isInteger(+count) || +count < 1 || +count > 16)
    throw Error("node research/E7/t3-paper.mjs output.jsonl [workers] [series]");
  const tasks = planPaper(which);
  if (!tasks.length) throw Error("Unknown series");
  const key = ({ key, scenario, arm, run }) => JSON.stringify([key, scenario, arm, run]);
  const done = new Set(
    existsSync(file)
      ? readFileSync(file, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((line) => key(JSON.parse(line)))
      : [],
  );
  const queue = tasks.filter((t) => !done.has(key(t)));
  let n = tasks.length - queue.length;
  for (let i = 0; i < Math.min(+count, queue.length); i++) {
    const w = new Worker(new URL(import.meta.url), { workerData: true });
    w.on("message", (row) => {
      if (row) {
        appendFileSync(file, JSON.stringify(row) + "\n");
        if (++n % 100 === 0 || n === tasks.length) console.log(n, "/", tasks.length);
      }
      w.postMessage(queue.pop() ?? null);
    });
  }
} else if (workerData) {
  parentPort.on("message", (task) => {
    if (task) parentPort.postMessage(runPaperTask(task));
    else parentPort.close();
  });
  parentPort.postMessage(null);
}
