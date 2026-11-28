// Read-only viewer, using OpenLifter's original tables and calculation engine.
import React from "react";
import { Provider } from "react-redux";
import { BrowserRouter, Link } from "react-router-dom";
import OpenLifterIntlProvider from "./components/translations/OpenLifterIntlProvider";
import ScoresheetView from "./components/ScoresheetView";
import configureStore from "./store";
import { startLiveViewer } from "./liveSync";

export default function LiveApp() {
  const [configured] = React.useState(() => configureStore({ language: "pt" }));
  const [status, setStatus] = React.useState("Conectando ao campeonato…");
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setStatus(detail.text);
      setReady(detail.ready);
    };
    window.addEventListener("openlifter-live-status", listener);
    const stop = startLiveViewer(configured.store);
    return () => {
      stop();
      window.removeEventListener("openlifter-live-status", listener);
    };
  }, [configured.store]);
  return (
    <Provider store={configured.store}>
      <OpenLifterIntlProvider>
        <BrowserRouter>
          <header
            style={{
              padding: "12px 20px",
              background: "#172b3a",
              color: "white",
              position: "sticky",
              top: 0,
              zIndex: 1000,
            }}
          >
            <strong>OpenLifter · Acompanhamento</strong>
            <span style={{ marginLeft: 20 }}>{status}</span>
            <nav style={{ marginTop: 6 }}>
              <Link style={{ color: "#9de4ff", marginRight: 20 }} to="/scoresheet">
                Ficha por grupo
              </Link>
              <a style={{ color: "#9de4ff" }} href="/source.zip">
                Código-fonte (AGPL)
              </a>
            </nav>
          </header>
          {ready ? <ScoresheetView status={status} /> : <p style={{ padding: 30 }}>{status}</p>}
        </BrowserRouter>
      </OpenLifterIntlProvider>
    </Provider>
  );
}
