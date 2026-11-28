import React from "react";
import ReactDOM from "react-dom";
import { act, Simulate } from "react-dom/test-utils";
import { Provider } from "react-redux";
import { applyMiddleware, createStore } from "redux";
import rootReducer from "../reducers/rootReducer";
import { overwriteStore } from "../actions/globalActions";
import { enterAttempt } from "../actions/liftingActions";
import { readOnlyMiddleware } from "../liveSync";
import ScoresheetView from "./ScoresheetView";

test("all nine attempts remain live in alphabetical order; group selection never dispatches or ranks", () => {
  window.history.replaceState(null, "", "/lifting?group=B");
  const source = require("../../sync/fixture.cjs")();
  const entry = source.registration.entries[0];
  source.registration.entries = [
    { ...entry, id: 1, flight: "B", name: "Zilda", squatKg: [150, 155, 160, 0, 0], squatStatus: [1, -1, 0, 0, 0] },
    { ...entry, id: 2, flight: "B", name: "Ágata" },
    { ...entry, id: 3, flight: "C", name: "Carlos" },
  ];
  source.registration.lookup = { 1: 0, 2: 1, 3: 2 };
  const store = createStore(rootReducer);
  store.dispatch(overwriteStore(source));
  const dispatch = jest.spyOn(store, "dispatch");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const render = () =>
    ReactDOM.render(
      <Provider store={store}>
        <ScoresheetView status="Ao vivo" />
      </Provider>,
      container,
    );
  act(() => {
    render();
  });
  expect(container.querySelector("tbody tr th")?.textContent).toContain("Ágata");
  expect(container.querySelectorAll("[data-attempt]")).toHaveLength(18);
  expect(container.querySelector('[data-attempt="1-SQ2"]')?.textContent).toContain("155 ✕");
  expect(container.querySelectorAll("thead th")).toHaveLength(27);
  expect(container.textContent).not.toMatch(/Colocação/);
  for (const heading of [
    "Equipe",
    "Ano de nasc.",
    "Divisão",
    "Best SQ",
    "Best BP",
    "Best DL",
    "TOTAL",
    "IPF GL Pts.",
    "IPF GL Coeff.",
  ])
    expect(container.textContent).toContain(heading);
  expect(container.querySelector('[data-best="1-SQ"]')?.textContent).toBe("150");
  const next = {
    ...source,
    registration: {
      ...source.registration,
      entries: source.registration.entries.map((e: typeof entry) =>
        e.id === 1 ? { ...e, benchKg: [87.5, 0, 0, 0, 0] } : e,
      ),
    },
  };
  act(() => {
    store.dispatch(overwriteStore(next));
  });
  expect(container.querySelector('[data-attempt="1-BP1"]')?.textContent).toBe("87,5");
  dispatch.mockClear();
  const group = container.querySelector('[aria-label="Grupo da ficha"]') as HTMLSelectElement;
  act(() => {
    group.value = "C";
    Simulate.change(group);
  });
  expect(container.querySelector("tbody")?.textContent).toContain("Carlos");
  expect(container.querySelectorAll("[data-attempt]")).toHaveLength(9);
  expect(store.getState().lifting.flight).toBe("A");
  expect(dispatch).not.toHaveBeenCalled();
  expect(container.querySelectorAll('input:not([type="search"])')).toHaveLength(0);
  act(() => {
    ReactDOM.unmountComponentAtNode(container);
  });
  container.remove();
  window.history.replaceState(null, "", "/");
});

test("viewer store still blocks arbitrary mutations including group actions", () => {
  const store = createStore(rootReducer, applyMiddleware(readOnlyMiddleware));
  const initial = store.getState();
  store.dispatch({ type: "SET_LIFTING_GROUP", day: 1, platform: 1, flight: "C", lift: "D" });
  store.dispatch(enterAttempt(1, "B", 1, 999));
  expect(store.getState()).toBe(initial);
});
