// Keep the workspace directly addressable for research automation and existing deep links.
const url = new URL(location.href);
if (["/","/index.html"].includes(url.pathname) && url.searchParams.get("workspace") !== "1") {
  const destination = new URL("/intro.html",url);
  destination.search = url.search;
  destination.hash = url.hash;
  location.replace(destination.href);
} else {
  import("./main.jsx").catch(error => {
    console.error("IMAS workbench startup failed",error);
    const root = document.getElementById("root");
    root.textContent = "Не удалось загрузить рабочий интерфейс. Обновите страницу.";
    root.setAttribute("role","alert");
  });
}
