// Dedicated workspace bootstrap. The root is a separate navigation document.
import("./main.jsx").catch(error => {
  console.error("IMAS workbench startup failed",error);
  const root = document.getElementById("root");
  root.textContent = "Не удалось загрузить рабочий интерфейс. Обновите страницу.";
  root.setAttribute("role","alert");
});
