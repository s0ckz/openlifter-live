// OpenLifter Internet Viewer. AGPL-3.0-or-later, like the upstream project.
import { Store, Middleware } from "redux";
import { GlobalState } from "./types/stateTypes";
import { getAge } from "./logic/entry";
const {
  validateState,
  samePublicState,
}: typeof import("./validation/publicMeet") = require("./validation/publicMeet.js");
import { reportLocalSaveFailure } from "./localSave";

const connectionHash = new URLSearchParams(window.location.hash.slice(1));
if (connectionHash.has("view")) sessionStorage.removeItem("openlifter-publish-token");
if (connectionHash.has("publish"))
  sessionStorage.setItem("openlifter-publish-token", connectionHash.get("publish") || "");
if (connectionHash.has("publish")) {
  connectionHash.delete("publish");
  const fragment = connectionHash.toString();
  window.history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search + (fragment ? "#" + fragment : ""),
  );
}
window.addEventListener("hashchange", () => {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  if (hash.has("publish") || hash.has("view")) window.location.reload();
});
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
  let pending: AbortController | undefined;
  let scheduled: number | undefined;
  const tell = (text: string, ready: boolean) => {
    window.dispatchEvent(new CustomEvent("openlifter-live-status", { detail: { text, ready } }));
  };
  async function poll() {
    try {
      if (!token) throw new Error("Abra o link de acompanhamento completo fornecido pelo organizador.");
      pending = new AbortController();
      const timeout = window.setTimeout(() => pending?.abort(), 10_000);
      let response: Response;
      let snapshot: { state: GlobalState } | undefined;
      try {
        response = await fetch("/api/state", {
          headers: { Authorization: `Bearer ${token}`, "If-None-Match": etag },
          cache: "no-store",
          signal: pending.signal,
        });
        if (response.ok && response.status !== 204) snapshot = await response.json();
      } finally {
        window.clearTimeout(timeout);
      }
      if (stopped) return;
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
        if (!snapshot) throw new Error("Não foi possível ler o placar. Tentando reconectar…");
        const state = snapshot.state;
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
      if (!stopped) scheduled = window.setTimeout(poll, 2_000);
    }
  }
  scheduled = window.setTimeout(poll, 0);
  return () => {
    stopped = true;
    pending?.abort();
    window.clearTimeout(scheduled);
  };
}

export function startOperatorBroadcast(store: Store<GlobalState>) {
  const token = sessionStorage.getItem("openlifter-publish-token");
  if (!token) return;
  // A recovery download must include the full local competition, including private registration fields.
  (window as Window & { __openlifterBackupState?: () => GlobalState }).__openlifterBackupState = () => store.getState();
  // Publish this operator's live store, never a shared localStorage snapshot.
  (window as Window & { __openlifterReadState?: () => GlobalState }).__openlifterReadState = () => {
    const state = store.getState();
    return validateState({
      ...state,
      registration: {
        ...state.registration,
        entries: state.registration.entries.map((entry) => ({ ...entry, resolvedAge: getAge(entry, state.meet.date) })),
      },
    });
  };
  (window as Window & { __openlifterReportSaveError?: () => void }).__openlifterReportSaveError =
    reportLocalSaveFailure;
  (
    window as Window & { __openlifterMatchesState?: (left: unknown, right: unknown) => boolean }
  ).__openlifterMatchesState = samePublicState;
  const script = document.createElement("script");
  script.src = "/bridge.js#publish=" + encodeURIComponent(token);
  document.head.appendChild(script);
}
