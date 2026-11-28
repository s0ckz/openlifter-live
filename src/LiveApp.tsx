// Read-only viewer, using OpenLifter's original tables and calculation engine.
import React from "react";
import { Provider } from "react-redux";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import OpenLifterIntlProvider from "./components/translations/OpenLifterIntlProvider";
import ResultsContainer from "./containers/ResultsContainer";
import LiftingContainer from "./containers/LiftingContainer";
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
              <Link style={{ color: "#9de4ff", marginRight: 20 }} to="/results">
                Resultados
              </Link>
              <Link style={{ color: "#9de4ff", marginRight: 20 }} to="/lifting">
                Placar da plataforma
              </Link>
              <a style={{ color: "#9de4ff" }} href="/source.zip">
                Código-fonte (AGPL)
              </a>
            </nav>
          </header>
          {ready ? (
            <Routes>
              <Route
                path="/lifting"
                element={
                  <div className="live-lifting">
                    <LiftingContainer />
                  </div>
                }
              />
              <Route
                path="*"
                element={
                  <div className="live-results">
                    <ResultsContainer />
                  </div>
                }
              />
            </Routes>
          ) : (
            <p style={{ padding: 30 }}>{status}</p>
          )}
          <style>{`.live-results .card-deck {display:none !important} .live-results input[type=file] {display:none !important} .live-lifting input,.live-lifting button,.live-lifting select {pointer-events:none;opacity:.7} .live-lifting {caret-color:transparent}`}</style>
        </BrowserRouter>
      </OpenLifterIntlProvider>
    </Provider>
  );
}
