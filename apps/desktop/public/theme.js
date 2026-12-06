// Apply the saved appearance before the first paint, including in Tauri's CSP.
try {
  document.documentElement.dataset.theme =
    localStorage.getItem("upchronos-theme") === "light" ? "light" : "dark";
} catch {
  document.documentElement.dataset.theme = "dark";
}
