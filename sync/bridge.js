/* OpenLifter Internet bridge. AGPL-3.0-or-later. No changes to the source meet. */
(() => {
  "use strict";
  const script = document.currentScript;
  const url = new URL(script.src);
  const token = new URLSearchParams(url.hash.slice(1)).get("publish");
  script.remove();
  if (!token || token.length < 32) return alert("Conexão inválida. Abra novamente o link de conexão.");
  if (window.__openlifterBroadcast) window.__openlifterBroadcast.stop();
  const controller = new AbortController();
  const publisherId = crypto.randomUUID();
  let sequence = 0, last = "", lastSent = 0, timer, stopped = false;
  const badge = document.createElement("div");
  Object.assign(badge.style, { position: "fixed", bottom: "8px", right: "8px", zIndex: 2147483647, background: "#163a2b", color: "white", padding: "10px 14px", borderRadius: "8px", font: "14px system-ui", boxShadow: "0 2px 10px #0005" });
  const label = document.createElement("span");
  const stop = document.createElement("button");
  stop.textContent = "Parar transmissão";
  Object.assign(stop.style, { marginLeft: "12px", cursor: "pointer" });
  badge.append(label, stop);
  document.body.append(badge);
  function status(text, ok) { label.textContent = text; badge.style.background = ok ? "#163a2b" : "#783b10"; }
  const api = { stop() { stopped = true; clearTimeout(timer); controller.abort(); badge.remove(); delete window.__openlifterBroadcast; } };
  window.__openlifterBroadcast = api;
  stop.onclick = api.stop;
  function read() {
    const raw = localStorage.getItem("persist:root");
    if (!raw) throw new Error("Abra a competição no OpenLifter antes de conectar.");
    const persisted = JSON.parse(raw);
    const state = {};
    for (const key of ["versions", "meet", "registration", "lifting", "language"]) {
      if (persisted[key] === undefined) throw new Error("Formato do OpenLifter não reconhecido.");
      state[key] = typeof persisted[key] === "string" ? JSON.parse(persisted[key]) : persisted[key];
    }
    // Private registration notes and membership/payment information never leave this PC.
    state.registration.entries = state.registration.entries.map(entry => {
      let age = entry.age;
      if (!age && entry.birthDate && state.meet.date) {
        const date = new Date(state.meet.date + "T12:00:00Z");
        const birth = new Date(entry.birthDate + "T12:00:00Z");
        age = date.getUTCFullYear() - birth.getUTCFullYear() - (date.getUTCMonth() < birth.getUTCMonth() || (date.getUTCMonth() === birth.getUTCMonth() && date.getUTCDate() < birth.getUTCDate()) ? 1 : 0);
      }
      const publicEntry = {};
      for (const key of ["id", "day", "platform", "flight", "name", "sex", "country", "state", "intendedWeightClassKg", "equipment", "divisions", "events", "lot", "team", "guest", "bodyweightKg", "squatRackInfo", "benchRackInfo", "squatKg", "benchKg", "deadliftKg", "squatStatus", "benchStatus", "deadliftStatus"])
        publicEntry[key] = entry[key];
      return { ...publicEntry, birthDate: "", age: Number.isFinite(age) ? age : 0, notes: "", memberId: "", paid: false, instagram: "" };
    });
    if (state.registration.entries.length === 0) throw new Error("Carregue o arquivo da competição para iniciar a transmissão. O placar remoto não será apagado.");
    return state;
  }
  async function tick() {
    try {
      const state = read();
      const serialized = JSON.stringify(state);
      if (serialized === last && Date.now() - lastSent < 15_000) return;
      const response = await fetch(url.origin + "/api/state", {
        method: "PUT", mode: "cors", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ publisherId, sequence: ++sequence, state })
      });
      if (!response.ok) throw new Error(response.status === 409 ? "Já existe outro PC transmitindo. Pare a outra conexão e aguarde 45 segundos." : "Falha no envio (" + response.status + "). Tentando novamente…");
      last = serialized; lastSent = Date.now();
      status("● Placar online · " + new Date().toLocaleTimeString("pt-BR"), true);
    } catch (error) { if (!stopped) status(error.message || "Sem conexão. Tentando novamente…", false); }
    finally { if (!stopped) timer = setTimeout(tick, 1000); }
  }
  const viewLink = document.createElement("a");
  viewLink.textContent = "Link dos atletas";
  Object.assign(viewLink.style, { color: "#c5fff0", marginLeft: "12px" });
  viewLink.target = "_blank"; viewLink.rel = "noreferrer";
  badge.append(viewLink);
  fetch(url.origin + "/api/links", { headers: { Authorization: "Bearer " + token }, signal: controller.signal })
    .then(response => response.ok ? response.json() : Promise.reject())
    .then(data => { viewLink.href = url.origin + "/results#view=" + encodeURIComponent(data.viewToken); })
    .catch(() => { viewLink.remove(); });
  status("Conectando placar…", true);
  tick();
})();
