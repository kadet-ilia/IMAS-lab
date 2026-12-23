// Keep the experiment mounted while the operator explores the architecture.
(() => {
  let modal;
  const hash = "#architecture";
  function sync() {
    if (location.hash !== hash) {
      if (modal) {
        modal.close();
        modal.remove();
        modal = null;
      }
      return;
    }
    if (modal) return;
    modal = document.createElement("dialog");
    modal.id = "architecture-view";
    modal.setAttribute("aria-label", "Архитектура и функционирование ИМАС");
    const frame = document.createElement("iframe");
    frame.title = "Архитектура и функционирование ИМАС";
    frame.allowFullscreen = true;
    const url = new URL("/architecture.html", location.href);
    url.searchParams.set(
      "theme",
      document.documentElement.dataset.themeMode || IMASTheme.read(),
    );
    url.searchParams.set(
      "from",
      location.pathname === "/workspace.html" ? "workspace" : "catalog",
    );
    frame.src = url.href;
    modal.append(frame);
    modal.addEventListener("cancel", (event) => {
      event.preventDefault();
      closeView();
    });
    document.body.append(modal);
    modal.showModal();
  }
  function closeView() {
    if (!modal) return;
    if (history.state?.imasArchitecture) history.back();
    else {
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
      sync();
    }
  }
  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-open-architecture]") || modal) return;
    history.pushState({ imasArchitecture: true }, "", hash);
    sync();
  });
  window.addEventListener("imas:close-architecture", closeView);
  window.addEventListener("hashchange", sync);
  window.addEventListener("DOMContentLoaded", sync);
})();
