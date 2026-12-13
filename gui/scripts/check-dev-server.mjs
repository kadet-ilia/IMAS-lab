import {readFile} from "node:fs/promises";
import {connect} from "node:net";

const port = Number(process.argv[2] ?? "5173");
const host = "127.0.0.1";
const listening = await new Promise(resolve => {
  const socket = connect({host, port});
  const finish = result => {
    socket.destroy();
    resolve(result);
  };
  socket.once("connect", () => finish(true));
  socket.once("error", () => finish(false));
  socket.setTimeout(500, () => finish(false));
});

// Exit codes are consumed by start_gui.bat.
if (!listening) {
  process.exitCode = 1;
} else {
  process.exitCode = 2;
  try {
    const [index, response, status] = await Promise.all([
      readFile(new URL("../index.html", import.meta.url), "utf8"),
      fetch(`http://${host}:${port}/`, {redirect: "error", signal: AbortSignal.timeout(2000)}),
      fetch(`http://${host}:${port}/api/ai/local/status`, {redirect: "error", signal: AbortSignal.timeout(2000)}),
    ]);
    const title = index.match(/<title>[^<]+<\/title>/)?.[0];
    if (response.ok && response.headers.get("content-type")?.includes("text/html") && title) {
      const html = await response.text();
      if (html.includes(title) && html.includes('src="/@vite/client"') && /src="\/src\/main\.jsx(?:\?[^"]*)?"/.test(html) &&
          status.ok && status.headers.get("content-type")?.includes("application/json") &&
          typeof (await status.json()).trustedLocalSession === "boolean") {
        process.exitCode = 0;
      }
    }
  } catch {
    // A listener that does not return the expected page is treated as occupied.
  }
}
