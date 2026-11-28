export function reportLocalSaveFailure() {
  (window as Window & { __openlifterLocalSaveError?: boolean }).__openlifterLocalSaveError = true;
  if (document.getElementById("openlifter-save-error")) return;
  const warning = document.createElement("div");
  warning.id = "openlifter-save-error";
  warning.setAttribute("role", "alert");
  warning.textContent =
    "Não foi possível salvar neste navegador. As edições estão na memória: use Salvar em arquivo para fazer um backup agora.";
  Object.assign(warning.style, {
    position: "fixed",
    top: "0",
    left: "0",
    right: "0",
    zIndex: "2147483647",
    background: "#8a220c",
    color: "white",
    padding: "12px",
    font: "bold 16px system-ui",
  });
  document.body.appendChild(warning);
}

// Do not use redux-persist's adapter that silently becomes a no-op when its
// initialization write probe fails. Reads still work when storage is full.
export const realBrowserStorage = {
  getItem: (key: string) => Promise.resolve().then(() => window.localStorage.getItem(key)),
  setItem: (key: string, value: string) => Promise.resolve().then(() => window.localStorage.setItem(key, value)),
  removeItem: (key: string) => Promise.resolve().then(() => window.localStorage.removeItem(key)),
};
