// AGPL-3.0-or-later. Read-only attempts, directly from the synchronized state.
import React from "react";
import { shallowEqual, useSelector } from "react-redux";
import { GlobalState } from "../types/stateTypes";
import { Entry } from "../types/dataTypes";
import { Flight } from "../types/dataTypes";
import { getWeightClassStr } from "../reducers/meetReducer";
import "./ScoresheetView.css";

const weight = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const bodyweight = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const movements = [
  { label: "SQ", title: "Agachamento", values: "squatKg", statuses: "squatStatus" },
  { label: "BP", title: "Supino", values: "benchKg", statuses: "benchStatus" },
  { label: "DL", title: "Terra", values: "deadliftKg", statuses: "deadliftStatus" },
] as const;

export default function ScoresheetView({ status = "" }: { status?: string }) {
  const { registration, lifting, meet } = useSelector(
    (state: GlobalState) => ({ registration: state.registration, lifting: state.lifting, meet: state.meet }),
    shallowEqual,
  );
  const main = React.useRef<HTMLElement>(null);
  const board = React.useRef<HTMLDivElement>(null);
  const table = React.useRef<HTMLTableElement>(null);
  const [group, setGroup] = React.useState(() => {
    const value = new URLSearchParams(window.location.search).get("group") || "active";
    return /^[A-P]$/.test(value) ? value : "active";
  });
  const [search, setSearch] = React.useState("");
  const onPlatform = registration.entries.filter(
    (entry) => entry.day === lifting.day && entry.platform === lifting.platform,
  );
  const selectedGroup = group === "active" ? lifting.flight : group;
  const groups = Array.from(new Set(onPlatform.map((entry) => entry.flight))).sort();
  const normalize = (text: string) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const rows = onPlatform
    .filter((entry) => entry.flight === selectedGroup && normalize(entry.name).includes(normalize(search)))
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR", { sensitivity: "base" }));
  React.useLayoutEffect(() => {
    let frame = 0;
    const measure = () => {
      if (!main.current || !board.current || !table.current) return;
      main.current.style.height = `${Math.max(0, window.innerHeight - main.current.getBoundingClientRect().top - 4)}px`;
      const width = board.current.clientWidth,
        height = board.current.clientHeight;
      if (!width || !height) return;
      const rowHeight = height / (rows.length + 2);
      table.current.style.fontSize = `${Math.max(9, Math.min(16, rowHeight * 0.75))}px`;
      table.current.style.setProperty("--score-padding", rowHeight > 26 ? "4px" : "1px");
      table.current.style.width = `${Math.max(width, 780)}px`;
      table.current.style.transform = "none";
      const scale = Math.min(1, width / table.current.offsetWidth, height / table.current.scrollHeight);
      table.current.style.transform = `scale(${scale})`;
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    schedule();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (board.current) observer?.observe(board.current);
    window.addEventListener("resize", schedule);
    document.addEventListener("fullscreenchange", schedule);
    return () => {
      observer?.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("fullscreenchange", schedule);
    };
  }, [rows.length, group, search, lifting.flight, status]);
  function category(entry: Entry) {
    const classes =
      entry.sex === "F"
        ? meet.weightClassesKgWomen
        : entry.sex === "M"
          ? meet.weightClassesKgMen
          : meet.weightClassesKgMx;
    return getWeightClassStr(classes, entry.bodyweightKg, "pt") || entry.intendedWeightClassKg || "—";
  }
  function changeGroup(value: string) {
    setGroup(value);
    const url = new URL(window.location.href);
    if (value === "active") url.searchParams.delete("group");
    else url.searchParams.set("group", value);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  return (
    <main className="scoresheet-view" ref={main}>
      <h1>Ficha de acompanhamento · Grupo {selectedGroup}</h1>
      <div className="scoresheet-status" role="status">
        {status}
      </div>
      <p>
        Dia {lifting.day} · Plataforma {lifting.platform} · Pesos em kg · {rows.length} atleta(s)
        {group === "active" ? " · Seguindo o grupo do operador" : ""}
      </p>
      <div className="scoresheet-filters">
        <label>
          Grupo{" "}
          <select aria-label="Grupo da ficha" value={group} onChange={(event) => changeGroup(event.target.value)}>
            <option value="active">Grupo do operador ({lifting.flight})</option>
            {(groups.includes(selectedGroup as Flight) ? groups : [selectedGroup as Flight, ...groups].sort()).map(
              (flight) => (
                <option key={flight} value={flight}>
                  Grupo {flight}
                  {groups.includes(flight) ? "" : " · sem atletas"}
                </option>
              ),
            )}
          </select>
        </label>
        <button
          type="button"
          className="scoresheet-fullscreen"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void main.current?.requestFullscreen?.().catch(() => {});
          }}
        >
          Tela cheia
        </button>
        <label>
          Atleta{" "}
          <input
            type="search"
            placeholder="Buscar por nome"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <span className="scoresheet-legend">
          <span className="scoresheet-good">✓ Válida</span> <span className="scoresheet-failed">✕ Inválida</span>{" "}
          <span>Sem marca: pedida</span>
        </span>
      </div>
      <div className="scoresheet-scroll" ref={board}>
        <table className="scoresheet-table" ref={table}>
          <thead>
            <tr>
              <th rowSpan={2} className="scoresheet-name">
                Nome e sobrenome
              </th>
              <th rowSpan={2}>Grupo</th>
              <th rowSpan={2}>Peso</th>
              <th rowSpan={2}>Cat.</th>
              {movements.map((movement) => (
                <th key={movement.label} colSpan={3}>
                  {movement.title}
                </th>
              ))}
            </tr>
            <tr>
              {movements.flatMap((movement) =>
                [0, 1, 2].map((index) => (
                  <th key={movement.label + index} title={movement.title}>
                    {movement.label}
                    {index + 1}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => (
              <tr key={entry.id}>
                <th scope="row" className="scoresheet-name" title={entry.name}>
                  {entry.name}
                  <small>{entry.divisions.join(" · ")}</small>
                </th>
                <td>{entry.flight}</td>
                <td>{entry.bodyweightKg ? bodyweight.format(entry.bodyweightKg) : "—"}</td>
                <td>
                  {entry.sex} · {category(entry)}
                </td>
                {movements.flatMap((movement) =>
                  [0, 1, 2].map((index) => {
                    const kg = entry[movement.values][index],
                      status = entry[movement.statuses][index];
                    return (
                      <td
                        key={movement.label + index}
                        data-attempt={`${entry.id}-${movement.label}${index + 1}`}
                        className={
                          status === 1 ? "scoresheet-good" : status === -1 ? "scoresheet-failed" : "scoresheet-pending"
                        }
                        title={`${movement.title} ${index + 1}: ${
                          status === 1 ? "válida" : status === -1 ? "inválida" : "pedida"
                        }`}
                      >
                        {kg ? weight.format(kg) : "—"}
                        {kg && status !== 0 ? (status === 1 ? " ✓" : " ✕") : ""}
                      </td>
                    );
                  }),
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="scoresheet-empty">Nenhum atleta encontrado neste grupo e plataforma.</p>}
      </div>
    </main>
  );
}
