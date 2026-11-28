// OpenLifter Internet Viewer. AGPL-3.0-or-later, like the upstream project.
import { Store, Middleware } from "redux";
import { GlobalState } from "./types/stateTypes";

const connectionHash = new URLSearchParams(window.location.hash.slice(1));
if (connectionHash.has("view")) sessionStorage.removeItem("openlifter-publish-token");
if (connectionHash.has("publish"))
  sessionStorage.setItem("openlifter-publish-token", connectionHash.get("publish") || "");
export const isLiveViewer =
  process.env.REACT_APP_SYNC_VIEWER === "true" && !sessionStorage.getItem("openlifter-publish-token");
const remoteUpdate = Symbol("live snapshot");
export const readOnlyMiddleware: Middleware = () => (next) => (action) => {
  if (action[remoteUpdate] || action.type === "CHANGE_LANGUAGE" || action.type.startsWith("@@redux/")) {
    return next(action);
  }
  return action;
};

export function startLiveViewer(store: Store) {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const token = hash.get("view") || sessionStorage.getItem("openlifter-view-token") || "";
  if (token) sessionStorage.setItem("openlifter-view-token", token);
  // Keep the capability out of links copied when switching between tables.
  if (hash.has("view")) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  let etag = "";
  let stopped = false;
  const tell = (text: string, ready: boolean) => {
    window.dispatchEvent(new CustomEvent("openlifter-live-status", { detail: { text, ready } }));
  };
  async function poll() {
    try {
      if (!token) throw new Error("Abra o link de acompanhamento completo fornecido pelo organizador.");
      const response = await fetch("/api/state", {
        headers: { Authorization: `Bearer ${token}`, "If-None-Match": etag },
        cache: "no-store",
      });
      const seen = response.headers.get("X-Publisher-Seen");
      const stale = !seen || Date.now() - Date.parse(seen) > 45_000;
      if (response.status === 204) {
        tell("Aguardando o PC principal conectar o campeonato…", false);
        return;
      }
      if (response.status !== 304) {
        if (!response.ok)
          throw new Error(
            response.status === 401
              ? "Link inválido. Peça um novo link ao organizador."
              : "Conexão interrompida. Tentando reconectar…",
          );
        const snapshot = await response.json();
        const state = snapshot.state as GlobalState;
        store.dispatch({ type: "OVERWRITE_STORE", store: { ...state, language: "pt" }, [remoteUpdate]: true });
        etag = response.headers.get("ETag") || "";
      }
      tell(
        stale
          ? "PC principal sem sinal recente — exibindo o último resultado recebido."
          : "Ao vivo · somente leitura · atualização a cada 2 segundos",
        true,
      );
    } catch (error) {
      tell(error instanceof Error ? error.message : "Tentando reconectar…", !!etag);
    } finally {
      if (!stopped) window.setTimeout(poll, 2_000);
    }
  }
  window.setTimeout(poll, 0);
  return () => {
    stopped = true;
  };
}

export function startOperatorBroadcast() {
  const token = sessionStorage.getItem("openlifter-publish-token");
  if (!token) return;
  // Use the same read-only bridge after redux-persist has saved the local meet.
  const script = document.createElement("script");
  script.src = "/bridge.js#publish=" + encodeURIComponent(token);
  document.head.appendChild(script);
}
